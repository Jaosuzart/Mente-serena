/**
 * Definições de tipos TypeScript para o cronograma centralizado do curso.
 */

export type ReleaseStatus = 'imediato' | 'agendado';

export interface CurriculumLesson {
    id: string;
    title: string;
    duration: string;
    desc: string;
    releaseStatus: ReleaseStatus;
    releaseLabel: string;
}

export interface CurriculumModule {
    id: number;
    order: string;
    title: string;
    instructorId: string;
    releaseStatus: ReleaseStatus;
    releaseLabel: string;
    isBonus: boolean;
    planRequirement: string;
    scheduledDay?: number;
    advancePrice?: number;
    lessons: CurriculumLesson[];
}

export interface UpcomingCourse {
    id: string;
    slug: string;
    title: string;
    instructorId: string;
    status: 'em_breve';
    statusLabel: string;
    planRequirement: string;
    desc: string;
}

export declare const CURRICULUM_MODULES: CurriculumModule[];
export declare const UPCOMING_COURSES: UpcomingCourse[];

declare global {
    interface Window {
        MenteSerenaCurriculum?: {
            CURRICULUM_MODULES: CurriculumModule[];
            UPCOMING_COURSES: UpcomingCourse[];
        };
    }
}
