"use client";

import { Clock, DoorOpen } from 'lucide-react';
import { MAX_ROOM_LIFETIME_MS, type Room, type RoomSettings } from '@droproom/shared';
import { Modal } from '../ui';

interface RoomSettingsModalProps {
  open: boolean;
  onClose: () => void;
  room: Room;
  now: number;
  onChange: (settings: Partial<RoomSettings>) => void;
}

function Setting({ id, icon, title, description, checked, disabled, note, onToggle }: {
  id: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  note?: string;
  onToggle: () => void;
}) {
  return (
    <div className="setting-row">
      <span className="w-9 h-9 rounded-xl grid place-items-center bg-[var(--surface)] text-[var(--muted)] shrink-0">{icon}</span>
      <div className="flex-1 min-w-0">
        <label htmlFor={id} className="block font-medium text-[14.5px] cursor-pointer">{title}</label>
        <p className="text-[13px] text-[var(--muted)] leading-snug mt-0.5">{description}</p>
        {note && <p className="text-[12.5px] text-[var(--warning)] mt-1">{note}</p>}
      </div>
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={onToggle} className="switch mt-1" />
    </div>
  );
}

export function RoomSettingsModal({ open, onClose, room, now, onChange }: RoomSettingsModalProps) {
  const extended = Boolean(room.extended);
  const autoJoin = Boolean(room.autoJoin);
  const pastDefault = now >= room.createdAt + MAX_ROOM_LIFETIME_MS;

  return (
    <Modal open={open} onClose={onClose} title="Room settings" labelledBy="room-settings-title" maxWidth={420}>
      <div className="modal-body pt-1">
        <Setting
          id="setting-extended"
          icon={<Clock size={17} />}
          title="Keep room for 24 hours"
          description="The room, its messages and files stay for up to a day instead of 2 hours — even if everyone leaves."
          checked={extended}
          disabled={extended && pastDefault}
          note={extended && pastDefault ? 'This room is already past 2 hours, so it can’t be shortened.' : undefined}
          onToggle={() => onChange({ extended: !extended })}
        />
        <Setting
          id="setting-autojoin"
          icon={<DoorOpen size={17} />}
          title="Anyone with the link can join"
          description="Visitors enter instantly as a guest — no name and no waiting for your approval."
          checked={autoJoin}
          onToggle={() => onChange({ autoJoin: !autoJoin })}
        />
        <p className="text-[12.5px] text-[var(--faint)] pt-2">Only you, the host, can change these. You can still remove anyone from the People list.</p>
      </div>
    </Modal>
  );
}
