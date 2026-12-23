(() => {
    'use strict';

    // Storage can be blocked by browser privacy settings. UI must still work.
    function readPreference(storageName, key) {
        try {
            return window[storageName].getItem(key);
        } catch {
            return null;
        }
    }

    function savePreference(storageName, key, value) {
        try {
            window[storageName].setItem(key, value);
        } catch {
            // The current-page action still succeeds without persistence.
        }
    }

    const themeToggle = document.getElementById('theme-toggle');
    const themeIcon = document.getElementById('theme-icon');

    function setTheme(theme) {
        document.documentElement.dataset.bsTheme = theme;
        if (themeToggle) {
            const isDark = theme === 'dark';
            themeToggle.setAttribute('aria-pressed', String(isDark));
            themeToggle.setAttribute('aria-label', isDark ? 'Ativar modo claro' : 'Ativar modo escuro');
        }
        if (themeIcon) {
            themeIcon.textContent = theme === 'dark' ? '☀' : '☾';
        }
    }

    setTheme(readPreference('localStorage', 'theme') === 'dark' ? 'dark' : 'light');
    if (themeToggle) {
        themeToggle.hidden = false;
        themeToggle.addEventListener('click', () => {
            const theme = document.documentElement.dataset.bsTheme === 'dark' ? 'light' : 'dark';
            setTheme(theme);
            savePreference('localStorage', 'theme', theme);
        });
    }

    const promoBanner = document.getElementById('promoBanner');
    const closePromo = document.getElementById('btnFecharPromo');
    if (promoBanner) {
        promoBanner.hidden = readPreference('sessionStorage', 'promoBannerFechado') === 'true';
        if (closePromo) closePromo.hidden = false;
        closePromo?.addEventListener('click', () => {
            promoBanner.hidden = true;
            savePreference('sessionStorage', 'promoBannerFechado', 'true');
            document.querySelector('.brand')?.focus();
        });
    }

    const cookieBanner = document.getElementById('cookieConsentBanner');
    const acceptCookies = document.getElementById('btnCookieAccept');
    if (cookieBanner && acceptCookies) {
        cookieBanner.hidden = readPreference('localStorage', 'cookieConsent') === 'true';
        acceptCookies.addEventListener('click', () => {
            cookieBanner.hidden = true;
            savePreference('localStorage', 'cookieConsent', 'true');
            document.querySelector('.support-link')?.focus();
        });
    }

    /**
     * Renderiza dinamicamente os cards de instrutores a partir da fonte centralizada
     * (`window.MenteSerenaInstructors`), com fallback de iniciais se a imagem não carregar.
     */
    function renderInstructors() {
        const grid = document.getElementById('instructors-grid');
        const registry = window.MenteSerenaInstructors;
        if (!grid || !registry || !Array.isArray(registry.INSTRUCTORS)) return;

        const fragment = document.createDocumentFragment();

        registry.INSTRUCTORS.forEach((instructor, index) => {
            const card = document.createElement('article');
            card.className = 'instructor-card';
            card.dataset.instructorId = instructor.id;

            const media = document.createElement('div');
            media.className = 'instructor-card__media';

            const fallback = document.createElement('span');
            fallback.className = 'instructor-card__fallback';
            fallback.setAttribute('aria-hidden', 'true');
            fallback.textContent = registry.getInstructorInitials(instructor.name);

            if (instructor.avatarUrl) {
                const img = document.createElement('img');
                img.className = 'instructor-card__avatar';
                img.src = instructor.avatarUrl;
                img.alt = instructor.avatarAlt || `Foto de ${instructor.name}`;
                img.width = 88;
                img.height = 88;
                img.loading = 'lazy';
                img.decoding = 'async';

                fallback.hidden = true;
                const showFallback = () => {
                    img.remove();
                    fallback.hidden = false;
                };
                img.addEventListener('error', showFallback);

                media.appendChild(img);
                media.appendChild(fallback);
            } else {
                media.appendChild(fallback);
            }

            const header = document.createElement('div');
            header.className = 'instructor-card__header';

            const orderBadge = document.createElement('span');
            orderBadge.className = 'instructor-card__index';
            orderBadge.setAttribute('aria-hidden', 'true');
            orderBadge.textContent = String(index + 1).padStart(2, '0');

            const nameHeading = document.createElement('h3');
            nameHeading.textContent = instructor.name;

            header.appendChild(orderBadge);
            header.appendChild(nameHeading);

            const role = document.createElement('p');
            role.className = 'instructor-card__role';
            role.textContent = instructor.role;

            const bio = document.createElement('p');
            bio.className = 'instructor-card__bio';
            bio.textContent = instructor.bio;

            card.appendChild(media);
            card.appendChild(header);
            card.appendChild(role);
            card.appendChild(bio);

            if (Array.isArray(instructor.specialties) && instructor.specialties.length > 0) {
                const list = document.createElement('ul');
                list.className = 'instructor-card__specialties';
                list.setAttribute('aria-label', `Especialidades de ${instructor.name}`);

                instructor.specialties.forEach(item => {
                    const li = document.createElement('li');
                    li.className = 'instructor-card__specialty';
                    li.textContent = item;
                    list.appendChild(li);
                });

                card.appendChild(list);
            }

            fragment.appendChild(card);
        });

        grid.replaceChildren(fragment);
    }

    /**
     * Renderiza dinamicamente o cronograma de módulos e aulas em um Accordion acessível (WAI-ARIA)
     * com suporte completo a teclado (Setas, Home, End, Enter e Espaço).
     */
    function renderCurriculumAccordion() {
        const container = document.getElementById('curriculum-accordion');
        const curriculum = window.MenteSerenaCurriculum;
        const instructors = window.MenteSerenaInstructors;
        if (!container || !curriculum || !Array.isArray(curriculum.CURRICULUM_MODULES)) return;

        const fragment = document.createDocumentFragment();
        const triggers = [];
        let lessonCounter = 0;

        curriculum.CURRICULUM_MODULES.forEach((mod, modIndex) => {
            const instructor = instructors?.getInstructorById(mod.instructorId);
            const instructorName = instructor ? instructor.name : 'Equipe Presença Magnética';
            const isExpanded = modIndex === 0;
            const triggerId = `module-trigger-${mod.id}`;
            const panelId = `module-panel-${mod.id}`;

            const item = document.createElement('article');
            item.className = `course-module ${mod.isBonus ? 'course-module--bonus' : ''}`.trim();

            const heading = document.createElement('h3');
            heading.className = 'course-module__heading';

            const trigger = document.createElement('button');
            trigger.type = 'button';
            trigger.id = triggerId;
            trigger.className = 'course-module__trigger';
            trigger.setAttribute('aria-expanded', String(isExpanded));
            trigger.setAttribute('aria-controls', panelId);

            const titleRow = document.createElement('span');
            titleRow.className = 'course-module__title-row';

            const numberEl = document.createElement('span');
            numberEl.className = 'course-module__number';
            numberEl.textContent = mod.order;

            const titleText = document.createElement('span');
            titleText.className = 'course-module__title';
            titleText.textContent = mod.title;

            titleRow.appendChild(numberEl);
            titleRow.appendChild(titleText);

            const metaRow = document.createElement('span');
            metaRow.className = 'course-module__meta';

            const instructorTag = document.createElement('span');
            instructorTag.className = 'course-module__instructor';
            instructorTag.textContent = `Instrutor: ${instructorName} · ${mod.lessons.length} aulas`;

            const statusBadge = document.createElement('span');
            statusBadge.className = `course-module__badge ${mod.releaseStatus === 'agendado' ? 'course-module__badge--scheduled' : ''}`.trim();
            statusBadge.textContent = mod.releaseLabel;

            metaRow.appendChild(instructorTag);
            metaRow.appendChild(statusBadge);

            const chevron = document.createElement('span');
            chevron.className = 'course-module__chevron';
            chevron.setAttribute('aria-hidden', 'true');
            chevron.textContent = isExpanded ? '−' : '+';

            const labelWrap = document.createElement('span');
            labelWrap.className = 'course-module__label';
            labelWrap.appendChild(titleRow);
            labelWrap.appendChild(metaRow);

            trigger.appendChild(labelWrap);
            trigger.appendChild(chevron);

            const panel = document.createElement('div');
            panel.id = panelId;
            panel.className = 'course-module__panel';
            panel.setAttribute('role', 'region');
            panel.setAttribute('aria-labelledby', triggerId);
            panel.hidden = !isExpanded;

            const list = document.createElement('ol');
            list.className = 'lesson-list';
            list.start = lessonCounter + 1;

            mod.lessons.forEach(lesson => {
                lessonCounter += 1;
                const li = document.createElement('li');
                li.className = 'lesson-list__item';

                const header = document.createElement('div');
                header.className = 'lesson-list__header';

                const lessonTitle = document.createElement('strong');
                lessonTitle.className = 'lesson-list__title';
                lessonTitle.textContent = `Aula ${lessonCounter}: ${lesson.title}`;

                const badges = document.createElement('span');
                badges.className = 'lesson-list__meta';

                const durationBadge = document.createElement('span');
                durationBadge.className = 'lesson-list__duration';
                durationBadge.textContent = lesson.duration;

                const releaseBadge = document.createElement('span');
                releaseBadge.className = `lesson-list__status ${lesson.releaseStatus === 'agendado' ? 'lesson-list__status--scheduled' : ''}`.trim();
                releaseBadge.textContent = lesson.releaseLabel;

                badges.appendChild(durationBadge);
                badges.appendChild(releaseBadge);

                header.appendChild(lessonTitle);
                header.appendChild(badges);

                const desc = document.createElement('p');
                desc.className = 'lesson-list__desc';
                desc.textContent = lesson.desc;

                li.appendChild(header);
                li.appendChild(desc);
                list.appendChild(li);
            });

            panel.appendChild(list);

            trigger.addEventListener('click', () => {
                const currentlyOpen = trigger.getAttribute('aria-expanded') === 'true';
                const nextState = !currentlyOpen;
                trigger.setAttribute('aria-expanded', String(nextState));
                panel.hidden = !nextState;
                chevron.textContent = nextState ? '−' : '+';
            });

            trigger.addEventListener('keydown', event => {
                const currentIdx = triggers.indexOf(trigger);
                if (currentIdx === -1) return;

                let targetIdx = null;
                if (event.key === 'ArrowDown') {
                    targetIdx = (currentIdx + 1) % triggers.length;
                } else if (event.key === 'ArrowUp') {
                    targetIdx = (currentIdx - 1 + triggers.length) % triggers.length;
                } else if (event.key === 'Home') {
                    targetIdx = 0;
                } else if (event.key === 'End') {
                    targetIdx = triggers.length - 1;
                }

                if (targetIdx !== null) {
                    event.preventDefault();
                    triggers[targetIdx].focus();
                }
            });

            triggers.push(trigger);
            heading.appendChild(trigger);
            item.appendChild(heading);
            item.appendChild(panel);
            fragment.appendChild(item);
        });

        container.replaceChildren(fragment);
    }

    /**
     * Renderiza os cursos complementares que serão ministrados em breve (Política e Feminismo e demais).
     */
    function renderUpcomingCourses() {
        const grid = document.getElementById('upcoming-courses-grid');
        const curriculum = window.MenteSerenaCurriculum;
        const instructors = window.MenteSerenaInstructors;
        if (!grid || !curriculum || !Array.isArray(curriculum.UPCOMING_COURSES)) return;

        const fragment = document.createDocumentFragment();
        curriculum.UPCOMING_COURSES.forEach(course => {
            const instructor = instructors?.getInstructorById(course.instructorId);
            const card = document.createElement('article');
            card.className = 'upcoming-course-card';

            const badge = document.createElement('span');
            badge.className = 'upcoming-course-card__badge';
            badge.textContent = course.statusLabel;

            const title = document.createElement('h3');
            title.className = 'upcoming-course-card__title';
            title.textContent = course.title;

            const meta = document.createElement('p');
            meta.className = 'upcoming-course-card__meta';
            meta.textContent = `Docente: ${instructor ? instructor.name : 'Equipe Presença Magnética'} · ${course.planRequirement}`;

            const desc = document.createElement('p');
            desc.className = 'upcoming-course-card__desc';
            desc.textContent = course.desc;

            card.appendChild(badge);
            card.appendChild(title);
            card.appendChild(meta);
            card.appendChild(desc);
            fragment.appendChild(card);
        });

        grid.replaceChildren(fragment);
    }

    renderInstructors();
    renderCurriculumAccordion();
    renderUpcomingCourses();

    /**
     * Os números do curso (aulas, módulos, minutos) são CALCULADOS a partir do
     * currículo e preenchidos aqui. Nunca escreva esses números à mão no HTML.
     */
    function renderCatalogStats() {
        const modules = window.MenteSerenaCurriculum?.CURRICULUM_MODULES || [];
        const lessons = modules.flatMap(m => m.lessons || []);
        const initialModules = modules.filter(m => !m.isBonus);
        const bonusModules = modules.filter(m => m.isBonus);
        const initialLessons = initialModules.flatMap(m => m.lessons || []);
        const bonusLessons = bonusModules.flatMap(m => m.lessons || []);

        const values = {
            'stat-modules': String(modules.length),
            'stat-initial-modules': String(initialModules.length),
            'stat-bonus-modules': String(bonusModules.length),
            'stat-lessons': String(lessons.length),
            'stat-initial-lessons': String(initialLessons.length),
            'stat-bonus-lessons': String(bonusLessons.length)
        };

        Object.entries(values).forEach(([id, value]) => {
            document.querySelectorAll(`[data-stat="${id}"]`).forEach(el => {
                el.textContent = value;
            });
        });

        // Atualiza também os textos com placeholders
        document.querySelectorAll('[data-stat-text="lessons"]').forEach(el => {
            el.textContent = `${lessons.length} aulas`;
        });
        document.querySelectorAll('[data-stat-text="modules"]').forEach(el => {
            el.textContent = `${modules.length} módulos`;
        });
    }

    renderCatalogStats();
})();
