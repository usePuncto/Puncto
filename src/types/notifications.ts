import { Timestamp } from 'firebase/firestore';

export type BookingNotificationEventType =
  | 'booking.created'
  | 'booking.confirmed'
  | 'booking.completed'
  | 'lesson_reschedule.pending'
  | 'tuition.due_soon'
  | 'tuition.due_today'
  | 'tuition.overdue';

/** Agendamentos e remarcações (portal do professor / prévia operacional). */
export const SCHEDULING_NOTIFICATION_EVENT_TYPES: BookingNotificationEventType[] = [
  'booking.created',
  'booking.confirmed',
  'booking.completed',
  'lesson_reschedule.pending',
];

/** Mensalidades — apenas gerentes e proprietários. */
export const TUITION_NOTIFICATION_EVENT_TYPES: BookingNotificationEventType[] = [
  'tuition.due_soon',
  'tuition.due_today',
  'tuition.overdue',
];

export interface BookingNotification {
  id: string;
  businessId: string;
  /** Agendamento, ou ID de `lessonRescheduleRequest` para notificações de remarcação. */
  bookingId: string;
  recipientUserId: string;
  eventType: BookingNotificationEventType;

  isRead: boolean;
  readAt: Timestamp | Date | null;
  createdAt: Timestamp | Date;

  // Minimal booking snapshot for UI rendering
  serviceName: string;
  professionalName: string;
  customerName: string;
  scheduledDateTime: Timestamp | Date;
  bookingStatus: string;
}

