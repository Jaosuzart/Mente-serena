/**
 * Definições de tipos TypeScript para o módulo centralizado de instrutores.
 * Permite autocomplete e checagem estática em IDEs sem alterar o runtime Vanilla JS.
 */

export interface Instructor {
    id: string;
    name: string;
    role: string;
    bio: string;
    avatarUrl: string;
    avatarAlt: string;
    specialties: string[];
}

export declare const INSTRUCTORS: Instructor[];
export declare function getInstructorInitials(name: string): string;
export declare function getInstructorById(id: string): Instructor | undefined;

declare global {
    interface Window {
        MenteSerenaInstructors?: {
            INSTRUCTORS: Instructor[];
            getInstructorInitials: typeof getInstructorInitials;
            getInstructorById: typeof getInstructorById;
        };
    }
}
