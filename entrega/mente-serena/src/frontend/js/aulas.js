(function () {
    'use strict';

    const api = globalThis.MenteSerenaApi;
    const feedback = document.getElementById('page-feedback');

    let catalog = null;
    let subscription = null;
    let entitlements = null;
    let allLessons = [];
    let currentIndex = 0;
    let completedLessonIds = new Set();
    let expandedModules = new Set();

    // ── Utilitários ──────────────────────────────────────────────────────────
    function setFeedback(message, type = 'info') {
        if (!feedback) return;
        if (!message) {
            feedback.hidden = true;
            feedback.textContent = '';
            return;
        }
        const prefix = { error: 'Erro: ', success: 'Sucesso: ' }[type] || '';
        feedback.textContent = `${prefix}${message}`;
        feedback.className = `aulas-feedback aulas-feedback--${type}`;
        feedback.hidden = false;
    }

    function initials(name) {
        if (!name) return 'MS';
        const parts = name.trim().split(/\s+/);
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }

    function isBonusUnlocked(moduleId) {
        if (!entitlements) return false;
        if (Array.isArray(entitlements.modules)) {
            const found = entitlements.modules.find(m => Number(m.id) === Number(moduleId));
            if (found) return Boolean(found.unlocked);
        }
        return false;
    }

    function isModuleUnlocked(module) {
        if (!module.isBonus) return true;
        return isBonusUnlocked(module.id);
    }

    // ── Montagem do catálogo em lista única de aulas ─────────────────────────
    function buildLessonList() {
        const modules = catalog?.modules || [];
        const flat = [];

        modules.forEach(module => {
            module.lessons.forEach(lesson => {
                flat.push({
                    id: lesson.id,
                    titulo: lesson.titulo || lesson.title,
                    descricao: lesson.descricao || lesson.desc || '',
                    duracao: lesson.duracao || lesson.duration || '',
                    moduleId: module.id,
                    moduleTitle: module.titulo || module.title,
                    moduleOrder: module.ordem || module.order,
                    moduleIsBonus: Boolean(module.isBonus),
                    instructor: module.instrutor || module.instructor || null
                });
            });
        });

        allLessons = flat;
    }

    // ── Renderização do acordeão de módulos ──────────────────────────────────
    function renderAccordion() {
        const container = document.getElementById('modules-accordion');
        if (!container) return;

        const modules = catalog?.modules || [];
        const fragment = document.createDocumentFragment();
        const triggers = [];

        modules.forEach(module => {
            const unlocked = isModuleUnlocked(module);
            const isExpanded = expandedModules.has(module.id);
            const triggerId = `mod-trigger-${module.id}`;
            const panelId = `mod-panel-${module.id}`;

            const article = document.createElement('article');
            article.className = 'aulas-module';
            if (module.isBonus) article.classList.add('aulas-module--bonus');

            const heading = document.createElement('h3');
            heading.className = 'aulas-module__heading';

            const trigger = document.createElement('button');
            trigger.type = 'button';
            trigger.id = triggerId;
            trigger.className = 'aulas-module__trigger';
            trigger.setAttribute('aria-expanded', String(isExpanded));
            trigger.setAttribute('aria-controls', panelId);

            const info = document.createElement('span');
            info.className = 'aulas-module__info';

            const title = document.createElement('span');
            title.className = 'aulas-module__title';
            title.textContent = `${module.ordem || module.order} · ${module.titulo || module.title}`;

            const meta = document.createElement('span');
            meta.className = 'aulas-module__meta';
            const instructorName = module.instrutor?.nome || module.instructor?.name || 'Equipe Mente Serena';
            const total = module.lessons.length;
            const done = module.lessons.filter(l => completedLessonIds.has(l.id || l.titulo)).length;
            meta.textContent = `${instructorName} · ${done}/${total} concluídas${unlocked ? '' : ' · bloqueado'}`;

            info.appendChild(title);
            info.appendChild(meta);

            const chevron = document.createElement('span');
            chevron.className = 'aulas-module__chevron';
            chevron.setAttribute('aria-hidden', 'true');
            chevron.textContent = isExpanded ? '−' : '+';

            trigger.appendChild(info);
            trigger.appendChild(chevron);

            trigger.addEventListener('click', () => {
                const open = expandedModules.has(module.id);
                if (open) expandedModules.delete(module.id);
                else expandedModules.add(module.id);
                trigger.setAttribute('aria-expanded', String(!open));
                panel.hidden = open;
                chevron.textContent = open ? '+' : '−';
            });

            trigger.addEventListener('keydown', (event) => {
                const index = triggers.indexOf(trigger);
                let target = null;
                if (event.key === 'ArrowDown') target = (index + 1) % triggers.length;
                else if (event.key === 'ArrowUp') target = (index - 1 + triggers.length) % triggers.length;
                else if (event.key === 'Home') target = 0;
                else if (event.key === 'End') target = triggers.length - 1;
                if (target !== null) {
                    event.preventDefault();
                    triggers[target].focus();
                }
            });

            triggers.push(trigger);
            heading.appendChild(trigger);

            const panel = document.createElement('div');
            panel.id = panelId;
            panel.className = 'aulas-module__panel';
            panel.hidden = !isExpanded;

            const list = document.createElement('ul');
            list.className = 'aulas-lesson-list';

            module.lessons.forEach(lesson => {
                const lessonId = lesson.id || lesson.titulo;
                const flatIndex = allLessons.findIndex(item => item.id === lessonId);
                const isCurrent = flatIndex === currentIndex;
                const done = completedLessonIds.has(lessonId);

                const li = document.createElement('li');

                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'aulas-lesson-item';
                if (isCurrent) {
                    button.classList.add('is-current');
                    button.setAttribute('aria-current', 'true');
                }
                button.addEventListener('click', () => loadLesson(flatIndex));

                const mark = document.createElement('span');
                mark.className = 'aulas-lesson-item__mark';
                mark.setAttribute('aria-hidden', 'true');
                mark.textContent = done ? '✓' : isCurrent ? '▶' : '○';

                const body = document.createElement('span');
                body.className = 'aulas-lesson-item__body';

                const name = document.createElement('span');
                name.className = 'aulas-lesson-item__title';
                name.textContent = lesson.titulo || lesson.title;

                const sub = document.createElement('span');
                sub.className = 'aulas-lesson-item__meta';
                sub.textContent = `${lesson.duracao || lesson.duration || ''}${done ? ' · concluída' : ''}`;

                body.appendChild(name);
                body.appendChild(sub);
                button.appendChild(mark);
                button.appendChild(body);

                li.appendChild(button);
                list.appendChild(li);
            });

            panel.appendChild(list);
            article.appendChild(heading);
            article.appendChild(panel);
            fragment.appendChild(article);
        });

        container.replaceChildren(fragment);
    }

    // ── Renderização da aula atual ───────────────────────────────────────────
    function renderLesson() {
        const lesson = allLessons[currentIndex];
        if (!lesson) return;

        expandedModules.add(lesson.moduleId);

        document.getElementById('current-module-order').textContent = lesson.moduleOrder || '';
        document.getElementById('current-module-title').textContent = lesson.moduleTitle;
        document.getElementById('current-lesson-title').textContent = `Aula: ${lesson.titulo}`;
        document.getElementById('lesson-detail-title').textContent = lesson.titulo;
        document.getElementById('lesson-detail-duration').textContent = lesson.duracao || '—';
        document.getElementById('lesson-detail-desc').textContent = lesson.descricao || '—';

        // Instrutor
        const instructorBox = document.getElementById('lesson-instructor-meta');
        if (instructorBox) {
            const instructor = lesson.instructor || { nome: 'Equipe Mente Serena', papel: '' };
            instructorBox.replaceChildren();

            const avatar = document.createElement('span');
            avatar.className = 'aulas-instructor__avatar';
            avatar.setAttribute('aria-hidden', 'true');
            avatar.textContent = initials(instructor.nome || instructor.name);

            const text = document.createElement('span');
            const name = document.createElement('strong');
            name.textContent = instructor.nome || instructor.name || 'Equipe Mente Serena';
            const role = document.createElement('small');
            role.textContent = instructor.papel || instructor.role || '';
            text.appendChild(name);
            text.appendChild(role);

            instructorBox.appendChild(avatar);
            instructorBox.appendChild(text);
        }

        // Bloqueio de módulo bônus
        const lockedBox = document.getElementById('lesson-locked');
        const lockedText = document.getElementById('lesson-locked-text');
        const advanceBtn = document.getElementById('btn-advance-module');
        const unlocked = isModuleUnlocked({ id: lesson.moduleId, isBonus: lesson.moduleIsBonus });

        if (lockedBox) {
            lockedBox.hidden = unlocked;
            if (!unlocked && lockedText) {
                lockedText.textContent =
                    'Este módulo bônus ainda não está liberado no seu plano. Você pode adiantá-lo quando quiser.';
            }
            if (advanceBtn) {
                advanceBtn.onclick = () => requestAdvance(lesson.moduleId);
                advanceBtn.hidden = !entitlements?.canAdvanceAnyBonus && !entitlements?.isActive;
            }
        }

        // Player
        const player = document.getElementById('player-container');
        if (player) {
            player.replaceChildren();
            const placeholder = document.createElement('p');
            placeholder.className = 'aulas-player__placeholder';

            if (!unlocked) {
                placeholder.textContent = 'Conteúdo bloqueado: libere o módulo bônus para assistir.';
                player.appendChild(placeholder);
            } else {
                // O vídeo real vem do banco de dados (aula.videoUrl). Quando não houver,
                // mostramos uma orientação clara em vez de um botão que não faz nada.
                placeholder.textContent = `Aula selecionada: ${lesson.titulo}. O vídeo desta aula será exibido aqui assim que o instrutor publicar o material.`;
                player.appendChild(placeholder);
            }
        }

        // Botões
        const prev = document.getElementById('btn-prev');
        const next = document.getElementById('btn-next');
        if (prev) prev.disabled = currentIndex === 0;
        if (next) next.disabled = currentIndex === allLessons.length - 1;

        // Marcar como concluída
        const doneBtn = document.getElementById('btn-mark-done');
        if (doneBtn) {
            const isDone = completedLessonIds.has(lesson.id);
            doneBtn.textContent = isDone ? 'Concluída ✓' : 'Marcar como concluída';
            doneBtn.setAttribute('aria-pressed', String(isDone));
            doneBtn.classList.toggle('is-done', isDone);
        }

        updateProgress();
        renderAccordion();
    }

    function updateProgress() {
        const bar = document.getElementById('course-progress');
        const text = document.getElementById('progress-text');
        const total = allLessons.length || 1;
        const done = completedLessonIds.size;
        const percent = Math.round((done / total) * 100);

        if (bar) {
            bar.value = percent;
            bar.textContent = `${percent}%`;
        }
        if (text) {
            text.textContent = `${percent}% concluído · ${done} de ${total} aulas`;
        }
    }

    function loadLesson(index) {
        if (index < 0 || index >= allLessons.length) return;
        currentIndex = index;
        renderLesson();
        document.getElementById('lesson-detail-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    // ── Assinatura ───────────────────────────────────────────────────────────
    function renderSubscription() {
        const planLabel = document.getElementById('sub-plan-label');
        const badge = document.getElementById('sub-badge-status');
        const count = document.getElementById('sub-lessons-count');

        if (!subscription) {
            if (planLabel) planLabel.textContent = 'Nenhuma assinatura ativa encontrada.';
            if (badge) {
                badge.textContent = 'Sem assinatura';
                badge.className = 'aulas-badge aulas-badge--warn';
            }
            if (count) count.textContent = 'Aulas iniciais liberadas em modo demonstração.';
            return;
        }

        if (planLabel) {
            planLabel.textContent = `${subscription.planoNome || subscription.plano || 'Plano'} · ${subscription.email || ''}`;
        }
        if (badge) {
            const active = Boolean(entitlements?.isActive);
            badge.textContent = String(subscription.status || '').toUpperCase() || '—';
            badge.className = `aulas-badge ${active ? 'aulas-badge--ok' : 'aulas-badge--warn'}`;
        }
        if (count && entitlements) {
            count.textContent = `${entitlements.unlockedLessonsCount} de ${entitlements.totalLessonsCount} aulas liberadas`;
        }
    }

    async function requestAdvance(moduloId) {
        if (!api.isAuthenticated) {
            window.location.href = 'login.html?next=aulas.html';
            return;
        }
        setFeedback('Solicitando adiantamento do módulo bônus...');
        try {
            const { response, data } = await api.post('/api/v1/subscriptions/advance', {
                modulo_id: moduloId
            });

            if (!response.ok) {
                throw new Error(data?.message || 'Não foi possível solicitar o adiantamento.');
            }

            const payload = data.data;
            if (payload?.unlockedImmediately) {
                setFeedback('Módulo liberado! Recarregando suas aulas...', 'success');
                await loadSubscription();
                renderLesson();
                return;
            }
            if (payload?.init_point && /^https?:\/\//i.test(payload.init_point)) {
                setFeedback('Redirecionando para o pagamento...');
                window.location.href = payload.init_point;
                return;
            }
            setFeedback('Adiantamento solicitado. Aguarde a confirmação.', 'success');
        } catch (error) {
            setFeedback(error.message, 'error');
        }
    }

    async function loadSubscription() {
        try {
            const { response, data } = await api.get('/api/v1/subscriptions/status');
            if (!response.ok) {
                subscription = null;
                entitlements = null;
                renderSubscription();
                return;
            }
            const payload = data.data;
            subscription = payload?.found ? payload.subscription : null;
            entitlements = payload?.entitlements || null;
            renderSubscription();
        } catch {
            subscription = null;
            entitlements = null;
            renderSubscription();
        }
    }

    async function loadProgress() {
        try {
            const { response, data } = await api.get('/api/v1/progress');
            if (response.ok && Array.isArray(data?.data?.lessons)) {
                completedLessonIds = new Set(data.data.lessons.filter(l => l.completed).map(l => l.lessonId));
            }
        } catch {
            completedLessonIds = new Set();
        }
    }

    async function markDone() {
        const lesson = allLessons[currentIndex];
        if (!lesson) return;

        const isDone = completedLessonIds.has(lesson.id);
        const method = isDone ? 'delete' : 'post';

        try {
            const { response } = await api[method]('/api/v1/progress', {
                aula_id: lesson.id,
                modulo_id: lesson.moduleId
            });

            if (!response.ok && method === 'post') {
                throw new Error('Não foi possível salvar o progresso.');
            }

            if (isDone) completedLessonIds.delete(lesson.id);
            else completedLessonIds.add(lesson.id);

            setFeedback(isDone ? 'Aula marcada como não concluída.' : 'Aula concluída! Bom trabalho.', 'success');
            renderLesson();
        } catch (error) {
            setFeedback(error.message, 'error');
        }
    }

    // ── Inicialização ────────────────────────────────────────────────────────
    async function init() {
        const authenticated = await api.restoreSession();

        if (authenticated) {
            document.getElementById('student-panel').hidden = false;
            const user = api.user || {};
            document.getElementById('student-name').textContent = user.nome || user.email || 'Aluno(a)';
        } else {
            document.getElementById('guest-panel').hidden = false;
            document.getElementById('btn-logout').hidden = true;
        }

        // Catálogo público: funciona mesmo sem login (mostra a estrutura do curso).
        try {
            const { response, data } = await api.get('/api/v1/courses/catalog');
            if (response.ok) catalog = data.data;
        } catch (error) {
            setFeedback('Não foi possível carregar o catálogo do curso.', 'error');
        }

        if (!catalog) return;

        buildLessonList();
        if (allLessons.length > 0) {
            expandedModules.add(allLessons[0].moduleId);
        }

        if (authenticated) {
            await Promise.all([loadSubscription(), loadProgress()]);
        }

        renderSubscription();
        renderLesson();

        // Restaura a última aula vista
        try {
            const saved = localStorage.getItem('ms_last_lesson');
            if (saved) {
                const index = allLessons.findIndex(l => l.id === saved);
                if (index >= 0) currentIndex = index;
            }
        } catch {
            // Ignora.
        }

        renderLesson();
    }

    // ── Eventos ──────────────────────────────────────────────────────────────
    document.getElementById('btn-prev')?.addEventListener('click', () => loadLesson(currentIndex - 1));
    document.getElementById('btn-next')?.addEventListener('click', () => loadLesson(currentIndex + 1));
    document.getElementById('btn-mark-done')?.addEventListener('click', markDone);

    document.getElementById('btn-logout')?.addEventListener('click', async () => {
        await api.logout();
        window.location.href = 'index.html';
    });

    document.addEventListener('keydown', (event) => {
        if (event.target.matches('input, textarea, select')) return;
        if (event.key === 'ArrowRight' && event.altKey) loadLesson(currentIndex + 1);
        if (event.key === 'ArrowLeft' && event.altKey) loadLesson(currentIndex - 1);
    });

    document.addEventListener('DOMContentLoaded', init);
})();
