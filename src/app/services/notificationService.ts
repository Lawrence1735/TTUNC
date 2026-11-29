/**
 * notificationService.ts
 * Covers /api/v1/notifications/*
 */

import { api } from './api';

export interface ApiNotification {
  id: number;
  user_id: number;
  title: string;
  message: string;
  type: string;
  read: boolean;
  related_id: string | null;
  action_url: string | null;
  created_at: string;
}

export interface NotificationPageMeta {
  current_page: number;
  per_page: number;
  total: number;
  last_page: number;
  unread_count: number;
}

export interface NotificationPage {
  data: ApiNotification[];
  meta: NotificationPageMeta | null;
}

type NotificationsResponse =
  | { data: ApiNotification[]; meta?: NotificationPageMeta }
  | ApiNotification[];

const normalizeNotifications = (payload: NotificationsResponse): NotificationPage => {
  if (Array.isArray(payload)) return { data: payload, meta: null };
  if (Array.isArray(payload.data)) return { data: payload.data, meta: payload.meta ?? null };
  throw new Error('Unexpected notifications response format.');
};

const notificationService = {
  getNotifications: (page = 1) =>
    api.get<NotificationsResponse>('notifications', { params: { page } }).then(r => normalizeNotifications(r.data)),

  markRead: (id: number) =>
    api.post(`notifications/${id}/read`),

  markAllRead: () =>
    api.post('notifications/read-all'),

  deleteNotification: (id: number) =>
    api.delete(`notifications/${id}`),
};

export default notificationService;
