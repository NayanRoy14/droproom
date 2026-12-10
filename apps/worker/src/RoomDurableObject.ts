import { DurableObject } from 'cloudflare:workers';
import { AwsClient } from 'aws4fetch';
import { Env } from './types';
import { 
  CHAT_MESSAGE_LIMIT,
  MAX_ROOM_LIFETIME_MS,
  EXTENDED_ROOM_LIFETIME_MS,
  SAFE_STORAGE_LIMIT_BYTES,
  MAX_FILE_SIZE_BYTES,
  MAX_ROOM_STORAGE_BYTES,
  STORAGE_WARNING_THRESHOLD_BYTES,
  STORAGE_CRITICAL_THRESHOLD_BYTES,
  UPLOAD_RESERVATION_TTL_SECONDS,
  STORAGE_RECONCILIATION_INTERVAL_SECONDS,
  StorageHealthState,
  StorageStats,
  ClientEvent, 
  ServerEvent, 
  Room, 
  Participant, 
  ChatMessage, 
  FileMetadata, 
  JoinRequest, 
  ReactionSummary 
} from '@droproom/shared';

export { MAX_ROOM_LIFETIME_MS };

export class RoomDurableObject extends DurableObject {
  env: Env;
  sessions: Map<WebSocket, { participantId?: string; isAdmin: boolean }> = new Map();
  roomId: string = '';
  adminToken: string = '';
  cleanupAlarmSet: boolean = false;

  private getSession(ws: WebSocket): { participantId?: string; isAdmin: boolean } | undefined {
    const mem = this.sessions.get(ws);
    if (mem) return mem;
    try {
      const att = (ws as any).deserializeAttachment();
      if (att) {
        this.sessions.set(ws, att);
        return att as { participantId?: string; isAdmin: boolean };
      }
    } catch (e) {}
    return undefined;
  }

  private setSession(ws: WebSocket, session: { participantId?: string; isAdmin: boolean }) {
    this.sessions.set(ws, session);
    try {
      (ws as any).serializeAttachment(session);
    } catch (e) {}
  }

  private ensureRoomLoaded() {
    if (!this.roomId) {
      const roomRow = this.ctx.storage.sql.exec('SELECT * FROM room LIMIT 1').toArray()[0];
      if (roomRow) {
        this.roomId = roomRow.id as string;
        this.adminToken = roomRow.admin_token as string;
      }
    }
  }

  private getAllWebSockets(closingWs?: WebSocket): WebSocket[] {
    let sockets: WebSocket[] = [];
    try {
      const s = (this.ctx as any).getWebSockets();
      if (s && s.length > 0) sockets = s;
    } catch (e) {}
    if (sockets.length === 0 && this.sessions.size > 0) {
      sockets = Array.from(this.sessions.keys());
    }
    return sockets.filter((ws: WebSocket) => ws !== closingWs && ws.readyState === 1);
  }

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.env = env;
    // Client heartbeats are answered by the runtime without waking the object.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"PING"}', '{"type":"PONG"}'));

    // Initialize SQLite tables if they don't exist
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS room (
        id TEXT PRIMARY KEY,
        admin_token TEXT,
        status TEXT,
        created_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS participants (
        id TEXT PRIMARY KEY,
        display_name TEXT,
        status TEXT,
        joined_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS join_requests (
        id TEXT PRIMARY KEY,
        display_name TEXT,
        created_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        sender_id TEXT,
        sender_name TEXT,
        content TEXT,
        created_at INTEGER,
        reply_to TEXT
      );
      CREATE TABLE IF NOT EXISTS reactions (
        id TEXT PRIMARY KEY,
        item_id TEXT,
        item_type TEXT,
        user_id TEXT,
        emoji TEXT,
        created_at INTEGER
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_reactions_user_item ON reactions (item_id, user_id);
      CREATE TABLE IF NOT EXISTS files (
        id TEXT PRIMARY KEY,
        object_key TEXT,
        original_name TEXT,
        size INTEGER,
        mime_type TEXT,
        uploader_id TEXT,
        uploader_name TEXT,
        created_at INTEGER
      );
    `);

    try {
      this.ctx.storage.sql.exec('ALTER TABLE messages ADD COLUMN reply_to TEXT');
    } catch (e) {}
    // Host-controlled room settings (added later; existing rooms keep the defaults).
    try { this.ctx.storage.sql.exec('ALTER TABLE room ADD COLUMN lifetime_ms INTEGER'); } catch (e) {}
    try { this.ctx.storage.sql.exec('ALTER TABLE room ADD COLUMN auto_join INTEGER DEFAULT 0'); } catch (e) {}
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS removed_participants (id TEXT PRIMARY KEY)');
  }

  /**
   * True only for an admitted guest. 'host'/'admin' are reserved: the host is
   * proven by the admin token, never by a session id (which anyone can send).
   */
  private isGuest(id: unknown): id is string {
    return typeof id === 'string' && id !== 'host' && id !== 'admin' && !!this.getParticipant(id);
  }

  private isRemoved(id: unknown): boolean {
    return typeof id === 'string' && this.ctx.storage.sql.exec('SELECT 1 FROM removed_participants WHERE id = ?', id).toArray().length > 0;
  }

  // ───────── Room settings helpers ─────────
  private getRoomRow(): Record<string, any> | undefined {
    return this.ctx.storage.sql.exec('SELECT * FROM room LIMIT 1').toArray()[0] as any;
  }

  private lifetimeOf(row: Record<string, any>): number {
    return Number(row.lifetime_ms) || MAX_ROOM_LIFETIME_MS;
  }

  private expiresAtOf(row: Record<string, any>): number {
    return (Number(row.created_at) || Date.now()) + this.lifetimeOf(row);
  }

  private roomPayload(row: Record<string, any>): Room {
    return {
      id: row.id as string,
      status: row.status as any,
      createdAt: row.created_at as number,
      expiresAt: this.expiresAtOf(row),
      extended: this.lifetimeOf(row) > MAX_ROOM_LIFETIME_MS,
      autoJoin: Number(row.auto_join) === 1,
    };
  }

  /** (Re)arm the alarm for the room's hard expiry. */
  private scheduleExpiry() {
    const row = this.getRoomRow();
    if (!row || row.status !== 'active') return;
    this.ctx.storage.setAlarm(Math.max(Date.now() + 1000, this.expiresAtOf(row)));
    this.cleanupAlarmSet = false;
  }

  private nextGuestName(): string {
    let max = 0;
    for (const r of this.ctx.storage.sql.exec('SELECT display_name FROM participants').toArray()) {
      const m = /^Guest (\d+)$/.exec(String(r.display_name));
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `Guest ${max + 1}`;
  }

  private approveRequest(requestId: string) {
    const req = this.ctx.storage.sql.exec('SELECT * FROM join_requests WHERE id = ?', requestId).toArray()[0];
    if (!req) return;
    const socket = this.getAllWebSockets().find(s => this.getSession(s)?.participantId === requestId);
    if (socket) {
      this.admit(socket, requestId, req.display_name as string);
    } else {
      // Requester has gone; admit them so they get in when they come back.
      this.ctx.storage.sql.exec('INSERT OR REPLACE INTO participants (id, display_name, status, joined_at) VALUES (?, ?, ?, ?)',
        requestId, req.display_name, 'offline', Date.now());
      this.ctx.storage.sql.exec('DELETE FROM join_requests WHERE id = ?', requestId);
      this.broadcast({ type: 'PARTICIPANT_JOINED', payload: this.getParticipant(requestId)! });
      this.broadcastToAdmins({ type: 'JOIN_REQUEST_RESOLVED', payload: { participantId: requestId } });
    }
  }

  /** Admits a socket as a participant and sends it the room. */
  private admit(ws: WebSocket, participantId: string, displayName: string) {
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO participants (id, display_name, status, joined_at) VALUES (?, ?, ?, ?)',
      participantId, displayName, 'online', Date.now());
    this.ctx.storage.sql.exec('DELETE FROM join_requests WHERE id = ?', participantId);
    const session = this.getSession(ws);
    this.setSession(ws, { ...(session || { isAdmin: false }), participantId });
    const participant = this.getParticipant(participantId)!;
    this.send(ws, { type: 'JOIN_APPROVED', payload: { sessionId: participantId, roomId: this.roomId, participant } });
    this.sendRoomState(ws, false);
    this.broadcast({ type: 'PARTICIPANT_JOINED', payload: participant }, ws);
    this.broadcastToAdmins({ type: 'JOIN_REQUEST_RESOLVED', payload: { participantId } });
  }

  private getReactionsForItem(itemId: string): ReactionSummary[] {
    const rows = this.ctx.storage.sql.exec(
      'SELECT emoji, COUNT(*) as count, GROUP_CONCAT(user_id) as user_ids FROM reactions WHERE item_id = ? GROUP BY emoji',
      itemId
    ).toArray();
    return rows.map(r => ({
      emoji: r.emoji as string,
      count: Number(r.count || 0),
      userIds: (r.user_ids as string)?.split(',') || []
    }));
  }

  /** True for the single storage-tracking object (it has the tracker table and no room). */
  private isGlobalStorageObject(): boolean {
    if (this.roomId === '__GLOBAL_STORAGE__') return true;
    const hasTracker = this.ctx.storage.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'global_storage_state'").toArray().length > 0;
    return hasTracker && !this.getRoomRow();
  }

  /** Starts the periodic storage maintenance (reservation pruning + hourly R2 recount). */
  private async ensureMaintenanceAlarm() {
    if ((await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(Date.now() + 60_000);
    }
  }

  private initGlobalStorageSchema() {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS global_storage_state (
        id TEXT PRIMARY KEY,
        actual_storage_bytes INTEGER NOT NULL DEFAULT 0,
        reserved_storage_bytes INTEGER NOT NULL DEFAULT 0,
        last_reconciled_at INTEGER NOT NULL DEFAULT 0,
        reconciliation_status TEXT NOT NULL DEFAULT 'ok',
        discrepancy_bytes INTEGER NOT NULL DEFAULT 0
      );
      INSERT OR IGNORE INTO global_storage_state (id, actual_storage_bytes, reserved_storage_bytes, last_reconciled_at, reconciliation_status, discrepancy_bytes)
      VALUES ('current', 0, 0, 0, 'ok', 0);

      CREATE TABLE IF NOT EXISTS storage_reservations (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        file_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        reserved_bytes INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        state TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_reservations_status ON storage_reservations (state, expires_at);
      CREATE INDEX IF NOT EXISTS idx_reservations_room ON storage_reservations (room_id);
      CREATE INDEX IF NOT EXISTS idx_reservations_file ON storage_reservations (file_id);

      CREATE TABLE IF NOT EXISTS cleaned_rooms (
        room_id TEXT PRIMARY KEY,
        bytes_released INTEGER NOT NULL,
        cleaned_at INTEGER NOT NULL
      );
    `);
  }

  private pruneExpiredReservations(now = Date.now()) {
    this.initGlobalStorageSchema();
    const expiredRows = this.ctx.storage.sql.exec(
      "SELECT id, reserved_bytes FROM storage_reservations WHERE state = 'pending' AND expires_at <= ?",
      now
    ).toArray();

    if (expiredRows.length > 0) {
      let expiredTotalBytes = 0;
      for (const row of expiredRows) {
        expiredTotalBytes += Number(row.reserved_bytes || 0);
        this.ctx.storage.sql.exec(
          "UPDATE storage_reservations SET state = 'expired' WHERE id = ?",
          row.id
        );
      }

      if (expiredTotalBytes > 0) {
        this.ctx.storage.sql.exec(
          "UPDATE global_storage_state SET reserved_storage_bytes = CASE WHEN reserved_storage_bytes >= ? THEN reserved_storage_bytes - ? ELSE 0 END WHERE id = 'current'",
          expiredTotalBytes,
          expiredTotalBytes
        );
        console.log(`[STORAGE BILLING SAFETY] Pruned ${expiredRows.length} expired reservations (${expiredTotalBytes} bytes)`);
      }
    }
  }

  private getGlobalStorageStats(): StorageStats {
    this.pruneExpiredReservations();
    const row = this.ctx.storage.sql.exec("SELECT * FROM global_storage_state WHERE id = 'current'").toArray()[0];
    const actualBytes = Math.max(0, Number(row?.actual_storage_bytes || 0));
    const reservedBytes = Math.max(0, Number(row?.reserved_storage_bytes || 0));
    const totalTrackedBytes = actualBytes + reservedBytes;
    const availableBytes = Math.max(0, SAFE_STORAGE_LIMIT_BYTES - totalTrackedBytes);

    let state: StorageHealthState = 'NORMAL';
    if (totalTrackedBytes >= SAFE_STORAGE_LIMIT_BYTES) {
      state = 'HARD_LIMIT';
    } else if (totalTrackedBytes >= STORAGE_CRITICAL_THRESHOLD_BYTES) {
      state = 'CRITICAL';
    } else if (totalTrackedBytes >= STORAGE_WARNING_THRESHOLD_BYTES) {
      state = 'WARNING';
    }

    return {
      actualBytes,
      reservedBytes,
      totalTrackedBytes,
      safeLimitBytes: SAFE_STORAGE_LIMIT_BYTES,
      availableBytes,
      warningThresholdBytes: STORAGE_WARNING_THRESHOLD_BYTES,
      criticalThresholdBytes: STORAGE_CRITICAL_THRESHOLD_BYTES,
      state,
      reconciliationStatus: (row?.reconciliation_status as any) || 'ok',
      lastReconciledAt: Number(row?.last_reconciled_at || 0),
      discrepancyBytes: Number(row?.discrepancy_bytes || 0),
    };
  }

  private async reconcileR2Storage(): Promise<{
    actualR2Bytes: number;
    objectCount: number;
    trackedBefore: number;
    discrepancy: number;
    status: 'ok' | 'discrepancy' | 'failed';
  }> {
    this.initGlobalStorageSchema();
    const beforeRow = this.ctx.storage.sql.exec("SELECT actual_storage_bytes FROM global_storage_state WHERE id = 'current'").toArray()[0];
    const trackedBefore = Math.max(0, Number(beforeRow?.actual_storage_bytes || 0));

    try {
      const aws = new AwsClient({
        accessKeyId: this.env.R2_ACCESS_KEY_ID,
        secretAccessKey: this.env.R2_SECRET_ACCESS_KEY,
        service: 's3',
        region: 'auto',
      });

      let continuationToken: string | null = null;
      let totalBytes = 0;
      let count = 0;
      let swept = 0;
      let isTruncated = true;

      while (isTruncated) {
        const listUrl = new URL(`https://${this.env.R2_BUCKET_NAME}.${this.env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com/?list-type=2`);
        if (continuationToken) {
          listUrl.searchParams.set('continuation-token', continuationToken);
        }
        const listReq = await aws.sign(new Request(listUrl.toString(), { method: 'GET' }));
        const listRes = await fetch(listReq);
        if (!listRes.ok) {
          throw new Error(`R2 list failed with status ${listRes.status}`);
        }
        const xml = await listRes.text();
        // No room outlives 24 hours, so anything older than 25 hours is a leftover
        // (failed cleanup, abandoned upload) and is deleted instead of counted.
        const cutoff = Date.now() - (EXTENDED_ROOM_LIFETIME_MS + 60 * 60 * 1000);
        for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
          const key = (m[1].match(/<Key>([\s\S]*?)<\/Key>/) || [])[1];
          const size = parseInt((m[1].match(/<Size>(\d+)<\/Size>/) || [])[1] || '0', 10);
          const modified = Date.parse((m[1].match(/<LastModified>([^<]+)<\/LastModified>/) || [])[1] || '');
          if (key && Number.isFinite(modified) && modified < cutoff) {
            const objectUrl = `https://${this.env.R2_BUCKET_NAME}.${this.env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com/${key.replace(/&amp;/g, '&').split('/').map(encodeURIComponent).join('/')}`;
            const del = await fetch(await aws.sign(new Request(objectUrl, { method: 'DELETE' }))).catch(() => null);
            if (del && (del.ok || del.status === 404)) { swept++; continue; }
          }
          totalBytes += size;
          count++;
        }

        const truncatedMatch = xml.match(/<IsTruncated>(true|false)<\/IsTruncated>/i);
        isTruncated = truncatedMatch ? truncatedMatch[1].toLowerCase() === 'true' : false;

        if (isTruncated) {
          const nextTokenMatch = xml.match(/<NextContinuationToken>(.*?)<\/NextContinuationToken>/);
          continuationToken = nextTokenMatch ? nextTokenMatch[1] : null;
          if (!continuationToken) break;
        }
      }

      const discrepancy = totalBytes - trackedBefore;
      const status: 'ok' | 'discrepancy' = discrepancy === 0 ? 'ok' : 'discrepancy';

      this.ctx.storage.sql.exec(
        "UPDATE global_storage_state SET actual_storage_bytes = ?, last_reconciled_at = ?, reconciliation_status = ?, discrepancy_bytes = ? WHERE id = 'current'",
        totalBytes, Date.now(), status, discrepancy
      );

      console.log(`[R2 RECONCILIATION] Completed: swept ${swept} leftover objects; actualR2=${totalBytes}B (${count} objs), trackedBefore=${trackedBefore}B, discrepancy=${discrepancy}B, status=${status}`);
      return { actualR2Bytes: totalBytes, objectCount: count, trackedBefore, discrepancy, status };
    } catch (err: any) {
      console.error('[R2 RECONCILIATION FAILED]', err);
      this.ctx.storage.sql.exec(
        "UPDATE global_storage_state SET reconciliation_status = 'failed' WHERE id = 'current'"
      );
      return { actualR2Bytes: trackedBefore, objectCount: 0, trackedBefore, discrepancy: 0, status: 'failed' };
    }
  }

  async fetch(request: Request): Promise<Response> {
    const roomRow = this.ctx.storage.sql.exec('SELECT * FROM room LIMIT 1').toArray()[0];
    if (roomRow) {
      this.roomId = roomRow.id as string;
      this.adminToken = roomRow.admin_token as string;
    }

    const url = new URL(request.url);

    if (url.pathname.startsWith('/global-storage/')) {
      this.initGlobalStorageSchema();
      await this.ensureMaintenanceAlarm();

      // 1. Atomic Reservation Check & Hold
      if (url.pathname === '/global-storage/reserve' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as any;
        const { roomId, fileId, userId, size } = body;
        const requestedSize = Number(size) || 0;

        if (!requestedSize || requestedSize <= 0) {
          return new Response(JSON.stringify({ error: 'Invalid file size', code: 'INVALID_SIZE' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' }
          });
        }

        if (requestedSize > MAX_FILE_SIZE_BYTES) {
          return new Response(JSON.stringify({ error: 'File exceeds 1 GB limit', code: 'FILE_TOO_LARGE' }), {
            status: 413,
            headers: { 'Content-Type': 'application/json' }
          });
        }

        const stats = this.getGlobalStorageStats();

        // Fail-closed check: if reconciliation failed, block new uploads
        if (stats.reconciliationStatus === 'failed') {
          return new Response(JSON.stringify({
            error: 'Storage reconciliation check in progress. New uploads are temporarily paused.',
            code: 'STORAGE_LIMIT_REACHED',
            state: 'CRITICAL',
            availableBytes: 0
          }), { status: 507, headers: { 'Content-Type': 'application/json' } });
        }

        // Critical threshold check (>= 7.5 GiB) or Hard limit check (>= 8 GiB)
        if (stats.state === 'CRITICAL' || stats.state === 'HARD_LIMIT' || requestedSize > stats.availableBytes || (stats.totalTrackedBytes + requestedSize > SAFE_STORAGE_LIMIT_BYTES)) {
          return new Response(JSON.stringify({
            error: 'Global storage safety ceiling reached (8 GiB limit). New uploads are paused to protect free-tier allowance.',
            code: 'STORAGE_LIMIT_REACHED',
            state: stats.state === 'NORMAL' ? 'CRITICAL' : stats.state,
            availableBytes: stats.availableBytes,
            safeLimitBytes: SAFE_STORAGE_LIMIT_BYTES
          }), { status: 507, headers: { 'Content-Type': 'application/json' } });
        }

        // ATOMIC RESERVATION in SQLite
        const reservationId = crypto.randomUUID();
        const now = Date.now();
        const expiresAt = now + UPLOAD_RESERVATION_TTL_SECONDS * 1000;

        this.ctx.storage.sql.exec(
          "INSERT INTO storage_reservations (id, room_id, file_id, user_id, reserved_bytes, created_at, expires_at, state) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')",
          reservationId, String(roomId || 'unknown'), String(fileId || crypto.randomUUID()), String(userId || 'anonymous'), requestedSize, now, expiresAt
        );

        this.ctx.storage.sql.exec(
          "UPDATE global_storage_state SET reserved_storage_bytes = reserved_storage_bytes + ? WHERE id = 'current'",
          requestedSize
        );

        const updatedStats = this.getGlobalStorageStats();

        return new Response(JSON.stringify({
          ok: true,
          reservationId,
          reservedBytes: requestedSize,
          expiresAt,
          availableBytes: updatedStats.availableBytes,
          state: updatedStats.state
        }), { headers: { 'Content-Type': 'application/json' } });
      }

      // 2. Commit completed upload (converting reservation to actual usage)
      if (url.pathname === '/global-storage/commit' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as any;
        const { reservationId, fileId, roomId, actualBytes } = body;
        const verifiedActualBytes = Number(actualBytes) || 0;

        const resRow = this.ctx.storage.sql.exec(
          "SELECT * FROM storage_reservations WHERE id = ? AND file_id = ? LIMIT 1",
          reservationId, fileId
        ).toArray()[0];

        if (!resRow) {
          return new Response(JSON.stringify({ error: 'Reservation not found', code: 'RESERVATION_NOT_FOUND' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' }
          });
        }

        if (resRow.state !== 'pending') {
          return new Response(JSON.stringify({ error: `Reservation already ${resRow.state}`, code: 'RESERVATION_ALREADY_RESOLVED' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' }
          });
        }

        const reservedBytes = Number(resRow.reserved_bytes || 0);

        // The stored object must be exactly what was reserved; otherwise release and refuse.
        if (verifiedActualBytes !== reservedBytes || resRow.room_id !== roomId) {
          this.ctx.storage.sql.exec("UPDATE storage_reservations SET state = 'released' WHERE id = ?", reservationId);
          this.ctx.storage.sql.exec(
            "UPDATE global_storage_state SET reserved_storage_bytes = CASE WHEN reserved_storage_bytes >= ? THEN reserved_storage_bytes - ? ELSE 0 END WHERE id = 'current'",
            reservedBytes, reservedBytes
          );
          return new Response(JSON.stringify({ error: 'Uploaded file does not match its reservation', code: 'SIZE_MISMATCH' }), {
            status: 409,
            headers: { 'Content-Type': 'application/json' }
          });
        }

        this.ctx.storage.sql.exec(
          "UPDATE storage_reservations SET state = 'completed' WHERE id = ?",
          reservationId
        );

        this.ctx.storage.sql.exec(
          "UPDATE global_storage_state SET reserved_storage_bytes = CASE WHEN reserved_storage_bytes >= ? THEN reserved_storage_bytes - ? ELSE 0 END, actual_storage_bytes = actual_storage_bytes + ? WHERE id = 'current'",
          reservedBytes, reservedBytes, verifiedActualBytes
        );

        return new Response(JSON.stringify({ ok: true, actualBytes: verifiedActualBytes }), {
          headers: { 'Content-Type': 'application/json' }
        });
      }

      // 3. Release cancelled or failed reservation
      if (url.pathname === '/global-storage/release-reservation' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as any;
        const { reservationId, fileId } = body;

        const resRow = this.ctx.storage.sql.exec(
          "SELECT * FROM storage_reservations WHERE (id = ? OR file_id = ?) AND state = 'pending' LIMIT 1",
          reservationId || '', fileId || ''
        ).toArray()[0];

        if (resRow) {
          const reservedBytes = Number(resRow.reserved_bytes || 0);
          this.ctx.storage.sql.exec("UPDATE storage_reservations SET state = 'released' WHERE id = ?", resRow.id);
          this.ctx.storage.sql.exec(
            "UPDATE global_storage_state SET reserved_storage_bytes = CASE WHEN reserved_storage_bytes >= ? THEN reserved_storage_bytes - ? ELSE 0 END WHERE id = 'current'",
            reservedBytes, reservedBytes
          );
        }

        return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
      }

      // 4. Release individual file
      if (url.pathname === '/global-storage/release-file' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as any;
        const { size } = body;
        const fileSize = Number(size) || 0;
        if (fileSize > 0) {
          this.ctx.storage.sql.exec(
            "UPDATE global_storage_state SET actual_storage_bytes = CASE WHEN actual_storage_bytes >= ? THEN actual_storage_bytes - ? ELSE 0 END WHERE id = 'current'",
            fileSize, fileSize
          );
        }
        return new Response(JSON.stringify({ ok: true, releasedBytes: fileSize }), {
          headers: { 'Content-Type': 'application/json' }
        });
      }

      // 5. Release entire room upon room destruction (Idempotent)
      if (url.pathname === '/global-storage/release-room' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as any;
        const { roomId, roomFilesBytes } = body;
        const releaseBytes = Number(roomFilesBytes) || 0;

        const cleanedRow = this.ctx.storage.sql.exec("SELECT * FROM cleaned_rooms WHERE room_id = ? LIMIT 1", roomId).toArray()[0];
        if (cleanedRow) {
          return new Response(JSON.stringify({ ok: true, alreadyCleaned: true, bytesReleased: 0 }), {
            headers: { 'Content-Type': 'application/json' }
          });
        }

        const pendingReservations = this.ctx.storage.sql.exec(
          "SELECT id, reserved_bytes FROM storage_reservations WHERE room_id = ? AND state = 'pending'",
          roomId
        ).toArray();

        let pendingBytesToRelease = 0;
        for (const p of pendingReservations) {
          pendingBytesToRelease += Number(p.reserved_bytes || 0);
          this.ctx.storage.sql.exec("UPDATE storage_reservations SET state = 'released' WHERE id = ?", p.id);
        }

        this.ctx.storage.sql.exec(
          "UPDATE global_storage_state SET actual_storage_bytes = CASE WHEN actual_storage_bytes >= ? THEN actual_storage_bytes - ? ELSE 0 END, reserved_storage_bytes = CASE WHEN reserved_storage_bytes >= ? THEN reserved_storage_bytes - ? ELSE 0 END WHERE id = 'current'",
          releaseBytes, releaseBytes, pendingBytesToRelease, pendingBytesToRelease
        );

        this.ctx.storage.sql.exec(
          "INSERT OR REPLACE INTO cleaned_rooms (room_id, bytes_released, cleaned_at) VALUES (?, ?, ?)",
          roomId, releaseBytes, Date.now()
        );

        console.log(`[STORAGE BILLING SAFETY] Released room ${roomId}: ${releaseBytes} actual bytes, ${pendingBytesToRelease} reserved bytes`);

        return new Response(JSON.stringify({ ok: true, bytesReleased: releaseBytes, pendingReleased: pendingBytesToRelease }), {
          headers: { 'Content-Type': 'application/json' }
        });
      }

      // 6. Authoritative Storage Stats
      if (url.pathname === '/global-storage/stats' && request.method === 'GET') {
        const stats = this.getGlobalStorageStats();
        return new Response(JSON.stringify(stats), { headers: { 'Content-Type': 'application/json' } });
      }

      // 7. R2 Reconciliation
      if (url.pathname === '/global-storage/reconcile' && request.method === 'POST') {
        const result = await this.reconcileR2Storage();
        const stats = this.getGlobalStorageStats();
        return new Response(JSON.stringify({ ok: result.status !== 'failed', result, stats }), {
          headers: { 'Content-Type': 'application/json' }
        });
      }

      // 8. Direct Storage Recording
      if (url.pathname === '/global-storage/record' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as any;
        const addBytes = Number(body?.size) || 0;
        if (addBytes > 0) {
          this.ctx.storage.sql.exec(
            "UPDATE global_storage_state SET actual_storage_bytes = actual_storage_bytes + ? WHERE id = 'current'",
            addBytes
          );
        }
        return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
      }

      // 9. Reset Global Storage (maintenance/testing)
      if (url.pathname === '/global-storage/reset' && request.method === 'POST') {
        this.ctx.storage.sql.exec("UPDATE global_storage_state SET actual_storage_bytes = 0, reserved_storage_bytes = 0, discrepancy_bytes = 0, reconciliation_status = 'ok' WHERE id = 'current'");
        this.ctx.storage.sql.exec("DELETE FROM storage_reservations");
        this.ctx.storage.sql.exec("DELETE FROM cleaned_rooms");
        return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
      }
    }

    if (url.pathname.startsWith('/global-discovery/')) {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS discoverable_rooms (
          room_id TEXT PRIMARY KEY,
          client_ip TEXT,
          ip_subnet TEXT,
          created_at INTEGER,
          last_active INTEGER,
          status TEXT DEFAULT 'active'
        );
      `);

      if (url.pathname === '/global-discovery/register' && request.method === 'POST') {
        const { roomId, clientIp, ipSubnet } = (await request.json().catch(() => ({}))) as any;
        const now = Date.now();
        this.ctx.storage.sql.exec(
          "INSERT OR REPLACE INTO discoverable_rooms (room_id, client_ip, ip_subnet, created_at, last_active, status) VALUES (?, ?, ?, ?, ?, 'active')",
          roomId, clientIp || '', ipSubnet || '', now, now
        );
        return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
      }

      if (url.pathname === '/global-discovery/deregister' && request.method === 'POST') {
        const { roomId } = (await request.json().catch(() => ({}))) as any;
        this.ctx.storage.sql.exec("DELETE FROM discoverable_rooms WHERE room_id = ?", roomId);
        return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
      }

      if (url.pathname === '/global-discovery/list' && request.method === 'GET') {
        const now = Date.now();
        // Prune entries older than the longest possible room lifetime
        this.ctx.storage.sql.exec("DELETE FROM discoverable_rooms WHERE created_at < ? OR status != 'active'", now - EXTENDED_ROOM_LIFETIME_MS);

        const targetIp = url.searchParams.get('ip') || '';
        const targetSubnet = url.searchParams.get('subnet') || '';

        const rows = this.ctx.storage.sql.exec(`
          SELECT room_id, created_at,
            CASE 
              WHEN client_ip = ? THEN 2
              WHEN ip_subnet = ? AND ip_subnet != '' THEN 1
              ELSE 0
            END as locality_score
          FROM discoverable_rooms
          WHERE status = 'active' AND (client_ip = ? OR (ip_subnet = ? AND ip_subnet != ''))
          ORDER BY locality_score DESC, created_at DESC
          LIMIT 30
        `, targetIp, targetSubnet, targetIp, targetSubnet).toArray();

        // The registry can go stale (missed removals, rooms nobody joined), so ask each
        // room directly: drop ended rooms for good, and hide rooms nobody is in.
        const checked = await Promise.all(rows.map(async r => {
          try {
            const res = await this.env.ROOM_DO.get(this.env.ROOM_DO.idFromName(String(r.room_id))).fetch(new Request('http://do/info'));
            if (res.status === 410 || res.status === 404) {
              this.ctx.storage.sql.exec('DELETE FROM discoverable_rooms WHERE room_id = ?', r.room_id);
              return null;
            }
            const info = await res.json().catch(() => ({})) as { onlineCount?: number };
            return (info.onlineCount ?? 0) > 0 ? r : null;
          } catch {
            return null;
          }
        }));

        return new Response(JSON.stringify({
          rooms: checked.filter(Boolean).slice(0, 15).map(r => ({
            roomId: r!.room_id,
            createdAt: r!.created_at,
            isLocal: true
          }))
        }), { headers: { 'Content-Type': 'application/json' } });
      }
    }

    if (request.method === 'POST' && url.pathname === '/init') {
      const { roomId, adminToken } = await request.json() as any;
      this.roomId = roomId;
      this.adminToken = adminToken;
      const now = Date.now();
      
      this.ctx.storage.sql.exec('INSERT OR IGNORE INTO room (id, admin_token, status, created_at, lifetime_ms, auto_join) VALUES (?, ?, ?, ?, ?, 0)',
        this.roomId, this.adminToken, 'active', now, MAX_ROOM_LIFETIME_MS);

      // If nobody opens the room within 5 minutes it closes (the alarm handler destroys
      // empty, non-extended rooms). The first connection re-arms it for the full lifetime.
      this.ctx.storage.setAlarm(now + 5 * 60 * 1000);
        
      return new Response('OK');
    }

    if (request.method === 'POST' && url.pathname === '/end-room') {
      const { adminToken } = await request.json() as any;
      if (!adminToken || adminToken !== this.adminToken) return new Response('Unauthorized', { status: 403 });

      this.broadcast({ type: 'ROOM_ENDED' });
      this.ctx.storage.sql.exec("UPDATE room SET status = 'ended' WHERE id = ?", this.roomId);

      try {
        const globalId = this.env.ROOM_DO.idFromName('__GLOBAL_STORAGE__');
        const globalDO = this.env.ROOM_DO.get(globalId);
        await globalDO.fetch(new Request('http://do/global-discovery/deregister', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roomId: this.roomId })
        }));
      } catch (e) {}

      setTimeout(() => {
        this.closeAll();
        this.ctx.waitUntil(this.destroyRoom());
      }, 1500);
      return new Response('OK');
    }

    if (request.method === 'GET' && (url.pathname === '/info' || url.pathname === '/status')) {
      const roomRow = this.ctx.storage.sql.exec('SELECT * FROM room WHERE id = ? LIMIT 1', this.roomId).toArray()[0];
      if (!roomRow || roomRow.status === 'ended') {
        return new Response(JSON.stringify({ status: 'ended' }), {
          status: 410,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      const participantCountRow = this.ctx.storage.sql.exec("SELECT COUNT(*) as count FROM participants WHERE status = 'online'").toArray()[0];
      const participantCount = Math.max(1, Number(participantCountRow?.count || 1));
      return new Response(JSON.stringify({ 
        status: roomRow.status, 
        roomId: roomRow.id, 
        createdAt: roomRow.created_at,
        expiresAt: this.expiresAtOf(roomRow),
        autoJoin: Number(roomRow.auto_join) === 1,
        onlineCount: this.getAllWebSockets().length > 0 ? Number(participantCountRow?.count || 0) : 0,
        participantCount
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (url.pathname === '/ws') {
      const upgradeHeader = request.headers.get('Upgrade');
      if (!upgradeHeader || upgradeHeader !== 'websocket') {
        return new Response('Expected Upgrade: websocket', { status: 426 });
      }

      const roomRow = this.ctx.storage.sql.exec('SELECT * FROM room WHERE id = ? LIMIT 1', this.roomId).toArray()[0];
      if (!roomRow || roomRow.status === 'ended') {
        return new Response('Room ended', { status: 410 });
      }

      const isAdmin = url.searchParams.get('adminToken') === this.adminToken;
      const rawPid = url.searchParams.get('participantId') || undefined;
      // 'host'/'admin' can only be claimed with the admin token.
      const participantId = rawPid && rawPid !== 'host' && rawPid !== 'admin' ? rawPid : undefined;

      const webSocketPair = new WebSocketPair();
      const [client, server] = Object.values(webSocketPair);

      this.ctx.acceptWebSocket(server);
      this.setSession(server, { participantId: isAdmin ? 'host' : participantId, isAdmin });

      this.ensureHostParticipant();

      // Load initial state if they are already a participant or admin
      if (!isAdmin && this.isRemoved(participantId)) {
        this.setSession(server, { isAdmin: false });
        this.send(server, { type: 'JOIN_REJECTED', payload: { reason: 'The host removed you from this room.', removed: true } });
        server.close(1000, 'removed');
      } else if (isAdmin || this.isGuest(participantId)) {
        if (isAdmin) {
          this.updateParticipantStatus('host', 'online');
        } else if (participantId) {
          this.updateParticipantStatus(participantId, 'online');
        }

        this.sendRoomState(server, isAdmin);

        if (isAdmin) {
          this.broadcast({ type: 'PARTICIPANT_JOINED', payload: this.getParticipant('host')! }, server);
        } else if (participantId) {
          this.broadcast({ type: 'PARTICIPANT_JOINED', payload: this.getParticipant(participantId)! }, server);
        }
      } else if (Number(roomRow.auto_join) === 1) {
        // Open room: let the visitor straight in under a guest name. The client sends a
        // random per-tab id so repeat connections from the same tab stay one guest.
        const guestId = participantId && /^[A-Za-z0-9-]{16,64}$/.test(participantId) ? participantId : generateId();
        this.admit(server, guestId, this.nextGuestName());
      } else {
        this.setSession(server, { isAdmin: false });
        this.send(server, { type: 'JOIN_REQUIRED' });
      }
      
      this.cancelCleanup();

      return new Response(null, {
        status: 101,
        webSocket: client,
      });
    }
    
    if (request.method === 'POST' && url.pathname === '/authorize-upload') {
      const { sessionId, adminToken, size } = await request.json() as any;
      const roomRow = this.ctx.storage.sql.exec('SELECT * FROM room WHERE id = ? LIMIT 1', this.roomId).toArray()[0];
      if (!roomRow || roomRow.status !== 'active') return new Response('Unauthorized', { status: 403 });

      // Check room lifetime cap (2 hours)
      if (Date.now() >= this.expiresAtOf(roomRow)) {
        return new Response(JSON.stringify({ error: 'This room has expired' }), { 
          status: 410,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const isAuth = (!!adminToken && adminToken === this.adminToken) || this.isGuest(sessionId);
      if (!isAuth) return new Response('Unauthorized', { status: 403 });

      // Enforce 2.5 GB max total storage per room
      if (typeof size === 'number' && size > 0) {
        const sizeRow = this.ctx.storage.sql.exec('SELECT COALESCE(SUM(size), 0) as total FROM files').toArray()[0];
        const currentRoomTotal = ((sizeRow?.total as number) || 0);
        if (currentRoomTotal + size > MAX_ROOM_STORAGE_BYTES) {
          return new Response(JSON.stringify({ 
            error: `Room storage limit exceeded. Max 2.5 GB allowed per room on free tier (currently ${(currentRoomTotal / (1024 * 1024)).toFixed(1)} MB used).` 
          }), { status: 413, headers: { 'Content-Type': 'application/json' } });
        }
      }

      return new Response('OK');
    }

    if (request.method === 'POST' && url.pathname.startsWith('/authorize-download/')) {
      const fileId = url.pathname.replace('/authorize-download/', '');
      const { sessionId, adminToken } = await request.json() as any;
      const roomRow = this.ctx.storage.sql.exec('SELECT * FROM room WHERE id = ? LIMIT 1', this.roomId).toArray()[0];
      if (!roomRow || roomRow.status !== 'active') return new Response('Unauthorized (room)', { status: 403 });

      const isAuth = (!!adminToken && adminToken === this.adminToken) || this.isGuest(sessionId);
      if (!isAuth) return new Response('Unauthorized (participant)', { status: 403 });

      const fileRow = this.ctx.storage.sql.exec('SELECT object_key, original_name FROM files WHERE id = ? LIMIT 1', fileId).toArray()[0];
      if (!fileRow) return new Response('File not found', { status: 404 });

      return new Response(JSON.stringify({ 
        objectKey: fileRow.object_key,
        originalName: fileRow.original_name
      }));
    }

    if (request.method === 'POST' && url.pathname.startsWith('/delete-file/')) {
      const fileId = url.pathname.replace('/delete-file/', '');
      const { sessionId, adminToken } = (await request.json().catch(() => ({}))) as any;
      
      const fileRow = this.ctx.storage.sql.exec('SELECT * FROM files WHERE id = ? LIMIT 1', fileId).toArray()[0];
      if (!fileRow) {
        return new Response(JSON.stringify({ error: 'File not found' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const isAdmin = !!adminToken && adminToken === this.adminToken;
      const isUploader = this.isGuest(sessionId) && fileRow.uploader_id === sessionId;
      if (!isUploader && !isAdmin) {
        return new Response(JSON.stringify({ error: 'Unauthorized to delete this file' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      const objectKey = fileRow.object_key as string;
      const fileSize = Number(fileRow.size || 0);

      try {
        const aws = new AwsClient({
          accessKeyId: this.env.R2_ACCESS_KEY_ID,
          secretAccessKey: this.env.R2_SECRET_ACCESS_KEY,
          service: 's3',
          region: 'auto',
        });
        const r2Url = new URL(`https://${this.env.R2_BUCKET_NAME}.${this.env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com/${objectKey}`);
        const delReq = await aws.sign(new Request(r2Url.toString(), { method: 'DELETE' }));
        await fetch(delReq);
      } catch (e) {
        console.error('Failed to delete file from R2:', e);
      }

      this.ctx.storage.sql.exec('DELETE FROM files WHERE id = ?', fileId);
      this.ctx.storage.sql.exec('DELETE FROM reactions WHERE item_id = ?', fileId);

      try {
        const globalId = this.env.ROOM_DO.idFromName('__GLOBAL_STORAGE__');
        const globalDO = this.env.ROOM_DO.get(globalId);
        this.ctx.waitUntil(globalDO.fetch(new Request('http://do/global-storage/release-file', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ size: fileSize })
        })));
      } catch (e) {}

      this.broadcast({ type: 'FILE_REMOVED', payload: { fileId } });
      return new Response(JSON.stringify({ ok: true, fileId }), {
        headers: { 'Content-Type': 'application/json' }
      });
    }



    if (request.method === 'POST' && url.pathname === '/file-complete') {
      const body = await request.json() as any;
      if (!body || typeof body !== 'object') {
        return new Response('Invalid payload', { status: 400 });
      }
      const { fileId, objectKey, originalName, size, mimeType, participantId, adminToken, sessionId } = body;
      
      this.ensureRoomLoaded();
      const roomRow = this.ctx.storage.sql.exec('SELECT * FROM room LIMIT 1').toArray()[0];
      if (!roomRow || roomRow.status !== 'active') return new Response('Unauthorized (room)', { status: 403 });

      // Verify authorization
      let isAuth = false;
      let effectiveUploaderId = participantId || sessionId;
      let effectiveUploaderName = 'Guest';

      if (adminToken && adminToken === this.adminToken) {
        isAuth = true;
        effectiveUploaderId = 'host';
        effectiveUploaderName = 'Host';
      } else if (this.isGuest(effectiveUploaderId)) {
        isAuth = true;
        effectiveUploaderName = this.getParticipant(effectiveUploaderId)!.displayName;
      }

      if (!isAuth) {
        return new Response('Unauthorized', { status: 403 });
      }

      // Validate objectKey prefix strictly matches room and fileId
      const expectedPrefix = `rooms/${this.roomId}/${fileId}/`;
      if (typeof objectKey !== 'string' || !objectKey.startsWith(expectedPrefix)) {
        return new Response('Invalid object key for room', { status: 400 });
      }

      if (typeof size !== 'number' || size <= 0 || size > MAX_FILE_SIZE_BYTES) {
        return new Response('Invalid file size', { status: 400 });
      }

      // Enforce 2.5 GB max total storage per room
      const sizeRow = this.ctx.storage.sql.exec('SELECT COALESCE(SUM(size), 0) as total FROM files').toArray()[0];
      const currentRoomTotal = ((sizeRow?.total as number) || 0);
      if (currentRoomTotal + size > MAX_ROOM_STORAGE_BYTES) {
        return new Response('Room storage quota exceeded (max 2.5 GB per room)', { status: 413 });
      }

      const file: FileMetadata = {
        id: fileId,
        objectKey,
        originalName: typeof originalName === 'string' ? originalName.slice(0, 255) : 'file',
        size,
        mimeType: typeof mimeType === 'string' ? mimeType : 'application/octet-stream',
        uploaderId: effectiveUploaderId,
        uploaderName: effectiveUploaderName,
        createdAt: Date.now()
      };
      
      this.ctx.storage.sql.exec('INSERT OR REPLACE INTO files (id, object_key, original_name, size, mime_type, uploader_id, uploader_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        file.id, file.objectKey, file.originalName, file.size, file.mimeType, file.uploaderId, file.uploaderName, file.createdAt);
        
      this.broadcast({ type: 'FILE_SHARED', payload: file });
      
      return new Response('OK');
    }

    return new Response('Not found in DO', { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== 'string') return;
    try {
      const event = JSON.parse(message) as ClientEvent;
      const session = this.getSession(ws);
      if (!session) return;

      switch (event.type) {
        case 'JOIN_REQUEST': {
          if (session.isAdmin || session.participantId) return; // Prevent duplicate requests
          const rawName = typeof event.payload?.displayName === 'string' ? event.payload.displayName.trim() : '';
          if (!rawName || rawName.length > 32) return; // Must be between 1 and 32 characters
          
          if (Number(this.getRoomRow()?.auto_join) === 1) {
            this.admit(ws, generateId(), rawName);
            break;
          }

          const requestId = generateId();
          this.ctx.storage.sql.exec('INSERT OR REPLACE INTO join_requests (id, display_name, created_at) VALUES (?, ?, ?)',
            requestId, rawName, Date.now());
          
          this.setSession(ws, { ...session, participantId: requestId });
          
          const request = { id: requestId, displayName: rawName, createdAt: Date.now() };
          this.broadcastToAdmins({ type: 'JOIN_REQUEST_RECEIVED', payload: request });
          break;
        }
        
        case 'JOIN_APPROVE': {
          if (!session.isAdmin) return;
          const { participantId } = event.payload;
          if (typeof participantId !== 'string' || !participantId) return;
          this.approveRequest(participantId);
          break;
        }

        case 'JOIN_REJECT': {
          if (!session.isAdmin) return;
          const { participantId } = event.payload;
          if (typeof participantId !== 'string' || !participantId) return;
          this.ctx.storage.sql.exec('DELETE FROM join_requests WHERE id = ?', participantId);
          for (const socket of this.getAllWebSockets()) {
            const sess = this.getSession(socket);
            if (sess?.participantId === participantId) {
              this.send(socket, { type: 'JOIN_REJECTED', payload: { reason: 'Admin rejected request' } });
              socket.close();
              this.sessions.delete(socket);
              break;
            }
          }
          this.broadcastToAdmins({ type: 'JOIN_REQUEST_RESOLVED', payload: { participantId } });
          break;
        }

        case 'REMOVE_PARTICIPANT': {
          if (!session.isAdmin) return;
          const { participantId } = event.payload;
          if (typeof participantId !== 'string' || !participantId) return;
          if (participantId === 'host' || participantId === 'admin') return;
          this.ctx.storage.sql.exec('DELETE FROM participants WHERE id = ?', participantId);
          // Remember the removal so reconnects (or open-room auto-join) don't let them back in.
          this.ctx.storage.sql.exec('INSERT OR IGNORE INTO removed_participants (id) VALUES (?)', participantId);
          for (const socket of this.getAllWebSockets()) {
            const sess = this.getSession(socket);
            if (sess?.participantId === participantId) {
              this.send(socket, { type: 'JOIN_REJECTED', payload: { reason: 'The host removed you from this room.', removed: true } });
              socket.close();
              this.sessions.delete(socket);
            }
          }
          this.broadcast({ type: 'PARTICIPANT_REMOVED', payload: { participantId } });
          break;
        }
        
        case 'CHAT_SEND': {
          if (!session.participantId && !session.isAdmin) return;
          const rawMessage = typeof event.payload?.message === 'string' ? event.payload.message : '';
          if (rawMessage.length > CHAT_MESSAGE_LIMIT || !rawMessage.trim()) return;
          let senderName = 'Host';
          let senderId = 'host';
          if (session.participantId && session.participantId !== 'host' && !session.isAdmin) {
            const p = this.getParticipant(session.participantId);
            if (!p) return;
            senderName = p.displayName;
            senderId = p.id;
          }

          let replyTo = undefined;
          let replyToDb = null;
          if (event.payload?.replyTo && typeof event.payload.replyTo === 'object') {
            const ref = event.payload.replyTo;
            if ((ref.type === 'message' || ref.type === 'file') && typeof ref.id === 'string' && typeof ref.name === 'string') {
              replyTo = {
                type: ref.type,
                id: String(ref.id).slice(0, 100),
                name: String(ref.name).slice(0, 100),
                preview: String(ref.preview || '').slice(0, 200)
              };
              replyToDb = JSON.stringify(replyTo);
            }
          }

          const msg: ChatMessage = {
            id: generateId(),
            roomId: this.roomId,
            senderId,
            senderName,
            message: rawMessage,
            timestamp: Date.now(),
            replyTo,
            reactions: []
          };
          this.ctx.storage.sql.exec('INSERT INTO messages (id, sender_id, sender_name, content, created_at, reply_to) VALUES (?, ?, ?, ?, ?, ?)',
            msg.id, msg.senderId, msg.senderName, msg.message, msg.timestamp, replyToDb);
          
          this.broadcast({ type: 'CHAT_MESSAGE', payload: msg });
          break;
        }

        case 'CHAT_DELETE': {
          if (!session.participantId && !session.isAdmin) return;
          const { messageId } = (event as any).payload || {};
          if (!messageId || typeof messageId !== 'string') return;

          const msgRow = this.ctx.storage.sql.exec('SELECT * FROM messages WHERE id = ? LIMIT 1', messageId).toArray()[0];
          if (!msgRow) return;

          const now = Date.now();
          const createdAt = Number(msgRow.created_at || 0);
          const TWO_MINUTES_MS = 2 * 60 * 1000;

          // Enforce 2-minute deletion window
          if (now - createdAt > TWO_MINUTES_MS) {
            this.send(ws, { type: 'ERROR', payload: { message: 'Messages can only be deleted within 2 minutes of sending.' } });
            return;
          }

          // Enforce author ownership (or host/admin)
          const isSender = (session.participantId && msgRow.sender_id === session.participantId) ||
                           (session.isAdmin && (msgRow.sender_id === 'host' || msgRow.sender_id === 'admin'));
          if (!isSender && !session.isAdmin) {
            this.send(ws, { type: 'ERROR', payload: { message: 'You can only delete your own messages.' } });
            return;
          }

          this.ctx.storage.sql.exec('DELETE FROM messages WHERE id = ?', messageId);
          this.ctx.storage.sql.exec('DELETE FROM reactions WHERE item_id = ?', messageId);
          this.broadcast({ type: 'CHAT_DELETED', payload: { messageId } });
          break;
        }

        case 'FILE_DELETE': {
          if (!session.participantId && !session.isAdmin) return;
          const { fileId } = (event as any).payload || {};
          if (!fileId || typeof fileId !== 'string') return;

          const fileRow = this.ctx.storage.sql.exec('SELECT * FROM files WHERE id = ? LIMIT 1', fileId).toArray()[0];
          if (!fileRow) return;

          const isUploader = (session.participantId && fileRow.uploader_id === session.participantId) ||
                             (session.isAdmin && (fileRow.uploader_id === 'host' || fileRow.uploader_id === 'admin'));
          if (!isUploader && !session.isAdmin) {
            this.send(ws, { type: 'ERROR', payload: { message: 'You can only delete files you uploaded.' } });
            return;
          }

          const objectKey = fileRow.object_key as string;
          const fileSize = Number(fileRow.size || 0);

          try {
            const aws = new AwsClient({
              accessKeyId: this.env.R2_ACCESS_KEY_ID,
              secretAccessKey: this.env.R2_SECRET_ACCESS_KEY,
              service: 's3',
              region: 'auto',
            });
            const r2Url = new URL(`https://${this.env.R2_BUCKET_NAME}.${this.env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com/${objectKey}`);
            const delReq = await aws.sign(new Request(r2Url.toString(), { method: 'DELETE' }));
            await fetch(delReq);
          } catch (e) {
            console.error('Failed to delete file from R2:', e);
          }

          this.ctx.storage.sql.exec('DELETE FROM files WHERE id = ?', fileId);
          this.ctx.storage.sql.exec('DELETE FROM reactions WHERE item_id = ?', fileId);

          try {
            const globalId = this.env.ROOM_DO.idFromName('__GLOBAL_STORAGE__');
            const globalDO = this.env.ROOM_DO.get(globalId);
            this.ctx.waitUntil(globalDO.fetch(new Request('http://do/global-storage/release-file', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ size: fileSize })
            })));
          } catch (e) {}

          this.broadcast({ type: 'FILE_REMOVED', payload: { fileId } });
          break;
        }

        case 'REACTION_TOGGLE': {
          if (!session.participantId && !session.isAdmin) return;
          const { itemId, itemType, emoji } = (event as any).payload || {};
          if (!itemId || !emoji || (itemType !== 'message' && itemType !== 'file')) return;
          const cleanEmoji = String(emoji).trim().slice(0, 10);
          if (!cleanEmoji) return;

          const userId = session.isAdmin ? 'host' : session.participantId!;

          // Check existing reaction for this user on this item
          const existing = this.ctx.storage.sql.exec(
            'SELECT id, emoji FROM reactions WHERE item_id = ? AND user_id = ? LIMIT 1',
            itemId, userId
          ).toArray()[0];

          if (existing && existing.emoji === cleanEmoji) {
            // Same emoji clicked again -> toggle off
            this.ctx.storage.sql.exec('DELETE FROM reactions WHERE id = ?', existing.id);
          } else if (existing) {
            // Different emoji clicked -> replace reaction (strictly 1 reaction per user per item)
            this.ctx.storage.sql.exec(
              'UPDATE reactions SET emoji = ?, created_at = ? WHERE id = ?',
              cleanEmoji, Date.now(), existing.id
            );
          } else {
            // New reaction
            this.ctx.storage.sql.exec(
              'INSERT INTO reactions (id, item_id, item_type, user_id, emoji, created_at) VALUES (?, ?, ?, ?, ?, ?)',
              generateId(), itemId, itemType, userId, cleanEmoji, Date.now()
            );
          }

          // Query aggregated reactions for this item and broadcast to all participants
          const reactions = this.getReactionsForItem(itemId);
          this.broadcast({
            type: 'REACTION_UPDATED',
            payload: { itemId, itemType, reactions }
          });
          break;
        }


        case 'ROOM_SETTINGS_UPDATE': {
          if (!session.isAdmin) return;
          const row = this.getRoomRow();
          if (!row || row.status !== 'active') return;
          const { extended, autoJoin } = (event.payload || {}) as { extended?: unknown; autoJoin?: unknown };
          if (typeof extended === 'boolean') {
            const lifetime = extended ? EXTENDED_ROOM_LIFETIME_MS : MAX_ROOM_LIFETIME_MS;
            if (!extended && Date.now() >= (Number(row.created_at) || 0) + MAX_ROOM_LIFETIME_MS) {
              this.send(ws, { type: 'ERROR', payload: { message: 'This room is already older than 2 hours, so it can’t be shortened.' } });
            } else {
              this.ctx.storage.sql.exec('UPDATE room SET lifetime_ms = ?', lifetime);
            }
          }
          if (typeof autoJoin === 'boolean') {
            this.ctx.storage.sql.exec('UPDATE room SET auto_join = ?', autoJoin ? 1 : 0);
            if (autoJoin) {
              // Let everyone who is already waiting in.
              for (const r of this.ctx.storage.sql.exec('SELECT id FROM join_requests').toArray()) {
                this.approveRequest(r.id as string);
              }
            }
          }
          this.scheduleExpiry();
          this.broadcast({ type: 'ROOM_UPDATED', payload: this.roomPayload(this.getRoomRow()!) });
          break;
        }

        case 'END_ROOM': {
          if (!session.isAdmin) return;
          this.broadcast({ type: 'ROOM_ENDED' });
          this.ctx.storage.sql.exec("UPDATE room SET status = 'ended' WHERE id = ?", this.roomId);
          try {
            const globalId = this.env.ROOM_DO.idFromName('__GLOBAL_STORAGE__');
            const globalDO = this.env.ROOM_DO.get(globalId);
            this.ctx.waitUntil(globalDO.fetch(new Request('http://do/global-discovery/deregister', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ roomId: this.roomId })
            })));
          } catch (e) {}
          setTimeout(() => {
            this.closeAll();
            this.ctx.waitUntil(this.destroyRoom());
          }, 1500);
          break;
        }
        
        case 'PING': {
          this.send(ws, { type: 'PONG' });
          break;
        }
      }
    } catch (e) {
      console.error(e);
    }
  }

  async webSocketClose(ws: WebSocket) {
    const session = this.getSession(ws);
    this.sessions.delete(ws);
    this.ensureRoomLoaded();
    
    const activeSockets = this.getAllWebSockets(ws);
    
    if (session?.isAdmin) {
      const remainingAdmin = activeSockets.some(s => this.getSession(s)?.isAdmin);
      if (!remainingAdmin) {
        this.updateParticipantStatus('host', 'offline');
        this.broadcast({ type: 'PARTICIPANT_LEFT', payload: { participantId: 'host' } });
      }
    } else if (session?.participantId) {
      const remainingParticipant = activeSockets.some(s => this.getSession(s)?.participantId === session.participantId);
      if (!remainingParticipant) {
        this.updateParticipantStatus(session.participantId, 'offline');
        this.broadcast({ type: 'PARTICIPANT_LEFT', payload: { participantId: session.participantId } });
      }
    }

    if (activeSockets.length === 0) {
      const roomRow = this.ctx.storage.sql.exec('SELECT status FROM room LIMIT 1').toArray()[0];
      if (roomRow && roomRow.status === 'active') {
        this.scheduleCleanup();
      }
    }
  }

  async webSocketError(ws: WebSocket) {
    await this.webSocketClose(ws);
  }

  async alarm() {
    if (this.isGlobalStorageObject()) {
      this.pruneExpiredReservations();
      const stats = this.getGlobalStorageStats();
      if (Date.now() - stats.lastReconciledAt >= STORAGE_RECONCILIATION_INTERVAL_SECONDS * 1000) {
        await this.reconcileR2Storage();
      }
      this.ctx.storage.setAlarm(Date.now() + 10 * 60 * 1000);
      return;
    }

    this.ensureRoomLoaded();
    const roomRow = this.ctx.storage.sql.exec('SELECT * FROM room LIMIT 1').toArray()[0];
    if (!roomRow) {
      this.cleanupAlarmSet = false;
      return;
    }

    const now = Date.now();
    const isMaxLifetimeReached = now >= this.expiresAtOf(roomRow);
    const activeSockets = this.getAllWebSockets();
    const isExtended = this.lifetimeOf(roomRow) > MAX_ROOM_LIFETIME_MS;

    // Extended rooms survive everyone leaving; default rooms are cleaned up when empty.
    if (!isMaxLifetimeReached && (activeSockets.length > 0 || isExtended)) {
      this.scheduleExpiry();
      return;
    }

    if (isMaxLifetimeReached) {
      console.log('[DO ALARM - ROOM LIFETIME REACHED - CLOSING ROOM]', this.roomId);
      this.broadcast({ type: 'ROOM_ENDED' });
      this.closeAll();
    }

    await this.destroyRoom();
  }

  private async destroyRoom() {
    this.ensureRoomLoaded();
    this.ctx.storage.sql.exec("UPDATE room SET status = 'ended' WHERE id = ?", this.roomId);

    // 1. Calculate total size and release immediately from global storage
    const sizeRow = this.ctx.storage.sql.exec('SELECT COALESCE(SUM(size), 0) as total FROM files').toArray()[0];
    const totalBytes = Number(sizeRow?.total || 0);

    if (this.roomId !== '__GLOBAL_STORAGE__') {
      try {
        const globalId = this.env.ROOM_DO.idFromName('__GLOBAL_STORAGE__');
        const globalDO = this.env.ROOM_DO.get(globalId);
        await globalDO.fetch(new Request('http://do/global-storage/release-room', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roomId: this.roomId, roomFilesBytes: totalBytes })
        }));
      } catch (e) {
        console.error('Failed to release global storage in destroyRoom:', e);
      }
    }

    // 2. Delete all registered files in R2
    const files = this.ctx.storage.sql.exec('SELECT object_key FROM files').toArray();
    const aws = new AwsClient({
      accessKeyId: this.env.R2_ACCESS_KEY_ID,
      secretAccessKey: this.env.R2_SECRET_ACCESS_KEY,
      service: 's3',
      region: 'auto',
    });

    const deletedKeys = new Set<string>();

    for (const file of files) {
      const objectKey = file.object_key as string;
      deletedKeys.add(objectKey);
      const r2Url = new URL(`https://${this.env.R2_BUCKET_NAME}.${this.env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com/${objectKey}`);
      try {
        const req = await aws.sign(new Request(r2Url.toString(), { method: 'DELETE' }));
        await fetch(req);
      } catch (e) {
        console.error('Failed to delete file from R2', e);
      }
    }

    // Also list and delete any orphan/unregistered uploads under prefix rooms/${this.roomId}/
    try {
      const listUrl = new URL(`https://${this.env.R2_BUCKET_NAME}.${this.env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com/?list-type=2&prefix=rooms/${this.roomId}/`);
      const listReq = await aws.sign(new Request(listUrl.toString(), { method: 'GET' }));
      const listRes = await fetch(listReq);
      if (listRes.ok) {
        const text = await listRes.text();
        const keyMatches = text.match(/<Key>(.*?)<\/Key>/g);
        if (keyMatches) {
          for (const match of keyMatches) {
            const key = match.replace(/<\/?Key>/g, '');
            if (!deletedKeys.has(key)) {
              const delUrl = new URL(`https://${this.env.R2_BUCKET_NAME}.${this.env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com/${key}`);
              const delReq = await aws.sign(new Request(delUrl.toString(), { method: 'DELETE' }));
              await fetch(delReq);
            }
          }
        }
      }
    } catch (e) {
      console.error('Failed to clean orphan objects from R2', e);
    }

    // 3. Cleanup all SQLite tables
    this.ctx.storage.sql.exec('DELETE FROM room');
    this.ctx.storage.sql.exec('DELETE FROM participants');
    this.ctx.storage.sql.exec('DELETE FROM join_requests');
    this.ctx.storage.sql.exec('DELETE FROM messages');
    this.ctx.storage.sql.exec('DELETE FROM files');
    this.ctx.storage.sql.exec('DELETE FROM reactions');
    this.ctx.storage.sql.exec('DELETE FROM removed_participants');
    this.cleanupAlarmSet = false;

    try {
      const globalId = this.env.ROOM_DO.idFromName('__GLOBAL_STORAGE__');
      const globalDO = this.env.ROOM_DO.get(globalId);
      await globalDO.fetch(new Request('http://do/global-discovery/deregister', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: this.roomId })
      }));
    } catch (e) {}
  }

  private scheduleCleanup() {
    if (this.cleanupAlarmSet) return;
    const row = this.getRoomRow();
    if (row && this.lifetimeOf(row) > MAX_ROOM_LIFETIME_MS) return; // kept until it expires
    const gracePeriod = parseInt(this.env.ROOM_CLEANUP_GRACE_SECONDS || '60', 10);
    this.ctx.storage.setAlarm(Date.now() + gracePeriod * 1000);
    this.cleanupAlarmSet = true;
  }

  private cancelCleanup() {
    // Replace any pending idle-cleanup alarm with the room's expiry alarm
    // (deleting it outright used to drop the lifetime limit too).
    try { this.scheduleExpiry(); } catch (e) {}
    this.cleanupAlarmSet = false;
  }

  private send(ws: WebSocket, event: ServerEvent) {
    try {
      ws.send(JSON.stringify(event));
    } catch (e) {}
  }

  private broadcast(event: ServerEvent, exclude?: WebSocket) {
    const str = JSON.stringify(event);
    for (const ws of this.getAllWebSockets()) {
      if (ws !== exclude) {
        try { ws.send(str); } catch (e) {}
      }
    }
  }

  private broadcastToAdmins(event: ServerEvent) {
    const str = JSON.stringify(event);
    for (const ws of this.getAllWebSockets()) {
      const sess = this.getSession(ws);
      if (sess?.isAdmin) {
        try { ws.send(str); } catch (e) {}
      }
    }
  }

  private getParticipant(id: string): Participant | undefined {
    const rows = this.ctx.storage.sql.exec('SELECT * FROM participants WHERE id = ?', id).toArray();
    if (rows.length === 0) return undefined;
    return {
      id: rows[0].id as string,
      displayName: rows[0].display_name as string,
      status: rows[0].status as any,
      joinedAt: rows[0].joined_at as number
    };
  }

  private updateParticipantStatus(id: string, status: string) {
    this.ctx.storage.sql.exec('UPDATE participants SET status = ? WHERE id = ?', status, id);
  }

  private ensureHostParticipant() {
    this.ctx.storage.sql.exec(
      'INSERT OR IGNORE INTO participants (id, display_name, status, joined_at) VALUES (?, ?, ?, ?)',
      'host', 'Host', 'online', Date.now()
    );
  }

  private sendRoomState(ws: WebSocket, isAdmin: boolean) {
    const roomRow = this.ctx.storage.sql.exec('SELECT * FROM room LIMIT 1').toArray()[0];
    if (!roomRow) return;
    
    const room: Room = this.roomPayload(roomRow);

    this.ensureHostParticipant();
    const hasAdmin = this.getAllWebSockets().some(s => this.getSession(s)?.isAdmin);
    this.updateParticipantStatus('host', hasAdmin ? 'online' : 'offline');

    const participants = this.ctx.storage.sql.exec(
      'SELECT * FROM participants ORDER BY CASE WHEN id = "host" THEN 0 ELSE 1 END, joined_at ASC'
    ).toArray().map(r => ({
      id: r.id as string,
      displayName: r.display_name as string,
      status: r.status as any,
      joinedAt: r.joined_at as number
    }));

    const reactionsMap = new Map<string, ReactionSummary[]>();
    const allReactionRows = this.ctx.storage.sql.exec(
      'SELECT item_id, emoji, COUNT(*) as count, GROUP_CONCAT(user_id) as user_ids FROM reactions GROUP BY item_id, emoji'
    ).toArray();
    for (const r of allReactionRows) {
      const itemId = r.item_id as string;
      if (!reactionsMap.has(itemId)) reactionsMap.set(itemId, []);
      reactionsMap.get(itemId)!.push({
        emoji: r.emoji as string,
        count: Number(r.count || 0),
        userIds: (r.user_ids as string)?.split(',') || []
      });
    }

    const messages = this.ctx.storage.sql.exec('SELECT * FROM messages ORDER BY created_at DESC LIMIT 100').toArray().reverse().map(r => {
      let replyTo = undefined;
      if (r.reply_to) {
        try { replyTo = JSON.parse(r.reply_to as string); } catch (e) {}
      }
      return {
        id: r.id as string,
        roomId: this.roomId,
        senderId: r.sender_id as string,
        senderName: r.sender_name as string,
        message: r.content as string,
        timestamp: r.created_at as number,
        replyTo,
        reactions: reactionsMap.get(r.id as string) || []
      };
    });

    const files = this.ctx.storage.sql.exec('SELECT * FROM files ORDER BY created_at DESC').toArray().map(r => ({
      id: r.id as string,
      objectKey: r.object_key as string,
      originalName: r.original_name as string,
      size: r.size as number,
      mimeType: r.mime_type as string,
      uploaderId: r.uploader_id as string,
      uploaderName: r.uploader_name as string,
      createdAt: r.created_at as number,
      reactions: reactionsMap.get(r.id as string) || []
    }));

    let joinRequests: JoinRequest[] | undefined;
    if (isAdmin) {
      joinRequests = this.ctx.storage.sql.exec('SELECT * FROM join_requests').toArray().map(r => ({
        id: r.id as string,
        displayName: r.display_name as string,
        createdAt: r.created_at as number
      }));
    }

    this.send(ws, {
      type: 'ROOM_STATE',
      payload: { room, participants, messages, files, joinRequests, isAdmin }
    });
  }
  
  private closeAll() {
    for (const ws of this.getAllWebSockets()) {
      try { ws.close(); } catch (e) {}
    }
    this.sessions.clear();
  }
}

function generateId() {
  return crypto.randomUUID();
}
