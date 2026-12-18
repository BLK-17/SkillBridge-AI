export const DESIGN_TOKENS: {
  theme: 'light';
  colors: Record<'paper' | 'surface' | 'ink' | 'muted' | 'teal' | 'tealLight' | 'amber' | 'coral' | 'border', string>;
  radii: Record<'card' | 'control' | 'pill', string>;
};

export const SUPPORTED_UI_LOCALES: readonly ['en', 'te', 'hi', 'mr'];

export function getVerdictBadgeMeta(verdict?: string): { label: string; variant: 'teal' | 'coral' | 'amber' | 'slate' };
export function formatRuntimeMemory(runtimeMs?: number, memoryKb?: number | null): string;
