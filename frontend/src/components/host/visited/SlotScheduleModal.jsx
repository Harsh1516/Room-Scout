import { InstantDialog } from '../../common/InstantDialog';
import { X, Calendar } from 'lucide-react';
import { VisitedSlotCalendarView } from './VisitedSlotCalendarView';

export function SlotScheduleModal({
  isOpen = false,
  guest = null,
  selectedRoomNumber = null,
  selectedCategory = null,
  hostProperty = null,
  allGuests = [],
  subTab = 'requests',
  onClose = () => {},
  onOpenOccupant,
}) {
  if (!isOpen || !guest || typeof document === 'undefined') return null;

  const guestName =
    guest.userName || guest.fullName || guest.guestName || guest.name || 'Guest';
  const roomNum = guest.roomNumber
    ? `Room ${String(guest.roomNumber).replace(/[^0-9]/g, '') || guest.roomNumber}`
    : '';
  const roomType = guest.roomType || '';
  const roomLabel = roomNum && roomType ? `${roomNum} • ${roomType}` : roomNum || roomType;

  return (
    <InstantDialog
      label={`${guestName} — Slot Schedule`}
      onDismiss={onClose}
      className="w-[calc(100%_-_1.5rem)] max-w-[460px]"
      backdrop="backdrop:bg-[#121418]/60 backdrop:backdrop-blur-xs"
    >
      <div className="w-full bg-white text-[#1f1b16] rounded-[28px] sm:rounded-[32px] shadow-[0_20px_50px_rgba(0,0,0,0.22)] border border-slate-200/90 overflow-hidden flex flex-col max-h-[88vh] select-none">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 bg-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Calendar className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[15px] sm:text-[16px] font-bold text-[#1f1b16] truncate leading-tight">
                {guestName} — Slot Schedule
              </h3>
              {roomLabel && (
                <p className="text-[11.5px] sm:text-xs text-slate-500 font-medium truncate mt-0.5">
                  {roomLabel}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            title="Close slot view (Esc)"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Centered Slot Calendar Body */}
        <div className="p-3 sm:p-4 overflow-y-auto custom-scrollbar">
          <VisitedSlotCalendarView
            guest={guest}
            onOpenOccupant={onOpenOccupant}
            selectedRoomNumber={selectedRoomNumber}
            selectedCategory={selectedCategory}
            hostProperty={hostProperty}
            allGuests={allGuests}
            onClose={onClose}
            subTab={subTab}
            hideBookedGuestBanner={true}
            forceLight={true}
          />
        </div>
      </div>
    </InstantDialog>
  );
}

export default SlotScheduleModal;
