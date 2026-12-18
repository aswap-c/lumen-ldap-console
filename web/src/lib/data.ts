import { api } from './api';
import type { Group, GroupsPage, Service, ServicesPage, User, UsersPage } from './types';

/** Fetches every user (pageSize max is 100; loops defensively for larger directories). */
export async function fetchAllUsers(signal?: AbortSignal): Promise<User[]> {
  const all: User[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const data = await api.get<UsersPage>(`/users?page=${page}&pageSize=100`, { signal });
    all.push(...(data.items ?? []));
    totalPages = Math.max(1, data.totalPages ?? 1);
    page += 1;
  } while (page <= totalPages && page <= 12);
  return all;
}

export async function fetchAllGroups(signal?: AbortSignal): Promise<Group[]> {
  const data = await api.get<GroupsPage>('/groups', { signal });
  return data.items ?? [];
}

export async function fetchAllServices(signal?: AbortSignal): Promise<Service[]> {
  const data = await api.get<ServicesPage>('/services', { signal });
  return data.items ?? [];
}

export function usersSearchHaystack(user: { cn?: string; uid?: string; mail?: string; title?: string; department?: string; employeeNumber?: string }): string {
  return [user.cn, user.uid, user.mail, user.title, user.department, user.employeeNumber]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}
