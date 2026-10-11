// One shape for every card in the projects grid, so a project card and the
// "+ New project" card can never differ. The grid cell is the size container
// that --rx-project-card-h measures its width from.

export const PROJECT_CARD_CELL = "@container";
export const PROJECT_CARD_SHAPE = "h-(--rx-project-card-h) w-full rounded-lg";
