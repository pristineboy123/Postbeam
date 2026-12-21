/**
 * templates.ts — reusable caption templates + hashtag groups.
 * Saved in localStorage; a database replaces this file later.
 */
export interface CaptionTemplate {
  id: string;
  name: string;
  /** Caption text, hashtags included at the end if wanted. */
  text: string;
  createdAt: string;
}

const KEY = "postbeam-templates-v1";
export const TEMPLATES_CHANGED_EVENT = "postbeam-templates-changed";

export function loadTemplates(): CaptionTemplate[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as CaptionTemplate[];
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

export function saveTemplates(list: CaptionTemplate[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event(TEMPLATES_CHANGED_EVENT));
}

export function addTemplate(name: string, text: string): CaptionTemplate[] {
  const list = [{ id: `tpl_${Date.now()}`, name: name.trim() || "Untitled template", text, createdAt: new Date().toISOString() }, ...loadTemplates()];
  saveTemplates(list);
  return list;
}

export function renameTemplate(id: string, name: string): CaptionTemplate[] {
  const list = loadTemplates().map((t) => (t.id === id ? { ...t, name: name.trim() || t.name } : t));
  saveTemplates(list);
  return list;
}

export function deleteTemplate(id: string): CaptionTemplate[] {
  const list = loadTemplates().filter((t) => t.id !== id);
  saveTemplates(list);
  return list;
}
