/**
 * team.ts — team seats (Professional plan).
 *
 * Members/invites are saved in localStorage for this preview.
 * Real invite emails + shared access activate when the backend
 * and email sending are connected — only this file changes then.
 */

export type TeamRole = "Editor" | "Manager" | "Viewer";

export const TEAM_ROLES: TeamRole[] = ["Editor", "Manager", "Viewer"];

export interface TeamMember {
  id: string;
  email: string;
  role: TeamRole;
  /** "invited" until real accounts exist and they accept. */
  status: "invited";
  invitedAt: string;
}

const KEY = "postbeam-team-v1";
export const TEAM_CHANGED_EVENT = "postbeam-team-changed";

export function loadTeam(): TeamMember[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as TeamMember[];
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

export function saveTeam(list: TeamMember[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event(TEAM_CHANGED_EVENT));
}

export function addTeamMember(email: string, role: TeamRole): TeamMember[] {
  const member: TeamMember = {
    id: `team_${Date.now()}`,
    email: email.trim().toLowerCase(),
    role,
    status: "invited",
    invitedAt: new Date().toISOString(),
  };
  const list = [member, ...loadTeam()];
  saveTeam(list);
  return list;
}

export function removeTeamMember(id: string): TeamMember[] {
  const list = loadTeam().filter((m) => m.id !== id);
  saveTeam(list);
  return list;
}
