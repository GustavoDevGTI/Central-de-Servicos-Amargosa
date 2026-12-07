import type { Service } from "./service-catalog";

export const vacationServiceId = "1doc-ferias-marcacao-e-alteracao";
export const originalTutorialVideo = "original";
export const tutorialVideoLimit = 25 * 1024 * 1024;

export const vacationTutorials = {
  tutorialVideo: { title: "Tutorial de férias", sectionId: "tutorial", defaultVideo: originalTutorialVideo, fileName: "ferias.mp4" },
  tutorialParceladasVideo: { title: "Tutorial de férias parceladas", sectionId: "tutorial-ferias-parceladas", defaultVideo: "ferias-parceladas", fileName: "ferias-parceladas.mp4" },
} as const;

export type TutorialVideoField = keyof typeof vacationTutorials;
export const tutorialVideoFields = Object.keys(vacationTutorials) as TutorialVideoField[];

export function isTutorialVideoField(key: string): key is TutorialVideoField {
  return Object.hasOwn(vacationTutorials, key);
}

export function defaultTutorialFile(video: string) {
  return tutorialVideoFields.map((field) => vacationTutorials[field]).find((tutorial) => tutorial.defaultVideo === video)?.fileName;
}

export function hasVacationTutorial(service: Pick<Service, "id">) {
  return service.id === vacationServiceId;
}

export function isUploadedTutorialVideo(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}

export function tutorialVideoForService(service: Pick<Service, "id" | "directEdit">, field: TutorialVideoField) {
  return hasVacationTutorial(service) ? service.directEdit?.fields[field] ?? vacationTutorials[field].defaultVideo : "";
}

export function tutorialVideoSrc(video: string) {
  return defaultTutorialFile(video) || isUploadedTutorialVideo(video) ? `/api/service-tutorial/${video}` : undefined;
}

export function tutorialVideoLabel(video: string) {
  if (defaultTutorialFile(video)) return "Vídeo original";
  return isUploadedTutorialVideo(video) ? `Vídeo enviado (${video.slice(0, 8)})` : "";
}
