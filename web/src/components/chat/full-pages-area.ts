// Area G owns the public share page, status page and not-found page. Those
// routes do not mount ChatThread. This module records that boundary so a
// later restyle of the full pages does not need to edit the thread.
export const FULL_PAGES_AREA = "full-pages" as const;
