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

    function isSafeHttpUrl(raw) {
        if (!raw || typeof raw !== 'string') return false;
        try {
            const url = new URL(raw.trim());
            return url.protocol === 'https:' || url.protocol === 'http:';
        } catch {
            return false;
        }
    }

    function resolveVideoEmbed(raw) {
        if (!isSafeHttpUrl(raw)) return null;
        const url = new URL(raw.trim());
        const host = url.hostname.replace(/^www\./, '').toLowerCase();

        if (host === 'youtube.com' || host === 'm.youtube.com') {
            const id = url.searchParams.get('v') || url.pathname.split('/embed/')[1]?.split('/')[0];
            if (id && /^[\w-]{6,20}$/.test(id)) {
                return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${id}` };
            }
        }
        if (host === 'youtu.be') {
            const id = url.pathname.replace(/^\//, '').split('/')[0];
            if (id && /^[\w-]{6,20}$/.test(id)) {
                return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${id}` };
            }
        }
        if (host === 'vimeo.com' || host === 'player.vimeo.com') {
            const match = url.pathname.match(/\/(\d+)/);
            if (match) {
                return { kind: 'iframe', src: `https://player.vimeo.com/video/${match[1]}` };
            }
        }
        if (/\.(mp4|webm|ogg)(\?|$)/i.test(url.pathname)) {
            return { kind: 'video', src: url.toString() };
        }
        return { kind: 'link', src: url.toString() };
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
                    videoUrl: lesson.videoUrl || lesson.video_url || '',
                    materialApoioUrl: lesson.materialApoioUrl || lesson.material_apoio_url || '',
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
            const instructorName = module.instrutor?.nome || module.instructor?.name || 'Equipe Presença Magnética';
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

            const panel = document.createElement('div');
            panel.id = panelId;
            panel.className = 'aulas-module__panel';
            panel.hidden = !isExpanded;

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
            const instructor = lesson.instructor || { nome: 'Equipe Presença Magnética', papel: '' };
            instructorBox.replaceChildren();

            const avatar = document.createElement('span');
            avatar.className = 'aulas-instructor__avatar';
            avatar.setAttribute('aria-hidden', 'true');
            avatar.textContent = initials(instructor.nome || instructor.name);

            const text = document.createElement('span');
            const name = document.createElement('strong');
            name.textContent = instructor.nome || instructor.name || 'Equipe Presença Magnética';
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
                advanceBtn.onclick = () => requestAdvance({ moduloId: lesson.moduleId });
                advanceBtn.hidden = !entitlements?.canAdvanceAnyBonus && !entitlements?.isActive;
            }
        }

        // Material de apoio
        const materialWrap = document.getElementById('lesson-material-wrap');
        const materialLink = document.getElementById('lesson-material-link');
        if (materialWrap && materialLink) {
            if (unlocked && isSafeHttpUrl(lesson.materialApoioUrl)) {
                materialLink.href = lesson.materialApoioUrl.trim();
                materialWrap.hidden = false;
            } else {
                materialWrap.hidden = true;
            }
        }

        // Player
        const player = document.getElementById('player-container');
        if (player) {
            player.replaceChildren();
            if (!unlocked) {
                const placeholder = document.createElement('p');
                placeholder.className = 'aulas-player__placeholder';
                placeholder.textContent = 'Conteúdo bloqueado: libere o módulo bônus para assistir.';
                player.appendChild(placeholder);
            } else {
                const media = resolveVideoEmbed(lesson.videoUrl);
                if (media?.kind === 'iframe') {
                    const iframe = document.createElement('iframe');
                    iframe.src = media.src;
                    iframe.title = lesson.titulo;
                    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
                    iframe.allowFullscreen = true;
                    player.appendChild(iframe);
                } else if (media?.kind === 'video') {
                    const video = document.createElement('video');
                    video.src = media.src;
                    video.controls = true;
                    video.playsInline = true;
                    video.preload = 'metadata';
                    player.appendChild(video);
                } else if (media?.kind === 'link') {
                    const link = document.createElement('a');
                    link.href = media.src;
                    link.target = '_blank';
                    link.rel = 'noopener noreferrer';
                    link.className = 'aulas-btn aulas-btn--primary';
                    link.textContent = 'Assistir vídeo da aula';
                    player.appendChild(link);
                } else {
                    const placeholder = document.createElement('p');
                    placeholder.className = 'aulas-player__placeholder';
                    placeholder.textContent = `Aula selecionada: ${lesson.titulo}. O vídeo desta aula será exibido aqui assim que o instrutor publicar o material.`;
                    player.appendChild(placeholder);
                }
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

        try {
            localStorage.setItem('ms_last_lesson', String(lesson.id));
        } catch {
            // Ignora.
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
        const billingInfo = document.getElementById('sub-billing-info');
        const badge = document.getElementById('sub-badge-status');
        const count = document.getElementById('sub-lessons-count');
        const advanceAllBtn = document.getElementById('btn-advance-all');
        const cancelBtn = document.getElementById('btn-cancel-subscription');
        const cancelBox = document.getElementById('cancel-confirm-box');

        if (cancelBox) cancelBox.hidden = true;

        if (!subscription) {
            if (planLabel) planLabel.textContent = 'Nenhuma assinatura ativa encontrada.';
            if (billingInfo) billingInfo.hidden = true;
            if (badge) {
                badge.textContent = 'Sem assinatura';
                badge.className = 'aulas-badge aulas-badge--warn';
            }
            if (count) count.textContent = 'Aulas iniciais liberadas em modo demonstração.';
            if (advanceAllBtn) advanceAllBtn.hidden = true;
            if (cancelBtn) cancelBtn.hidden = true;
            return;
        }

        if (planLabel) {
            planLabel.textContent = `${subscription.planoNome || subscription.plano || 'Plano'} · ${subscription.email || ''}`;
        }
        if (billingInfo) {
            const parts = [];
            if (subscription.subscriptionCode) parts.push(`Código: ${subscription.subscriptionCode}`);
            if (subscription.proximoVencimento) {
                const dt = new Date(subscription.proximoVencimento);
                if (!Number.isNaN(dt.getTime())) {
                    parts.push(`Próxima renovação: ${dt.toLocaleDateString('pt-BR')}`);
                }
            }
            if (parts.length > 0) {
                billingInfo.textContent = parts.join(' · ');
                billingInfo.hidden = false;
            } else {
                billingInfo.hidden = true;
            }
        }

        const active = Boolean(entitlements?.isActive);
        if (badge) {
            badge.textContent = String(subscription.status || '').toUpperCase() || '—';
            badge.className = `aulas-badge ${active ? 'aulas-badge--ok' : 'aulas-badge--warn'}`;
        }
        if (count && entitlements) {
            count.textContent = `${entitlements.unlockedLessonsCount} de ${entitlements.totalLessonsCount} aulas liberadas`;
        }

        const hasLockedBonus = Array.isArray(entitlements?.modules)
            && entitlements.modules.some(m => m.isBonus && !m.unlocked);

        if (advanceAllBtn) {
            advanceAllBtn.hidden = !(active && hasLockedBonus);
        }
        if (cancelBtn) {
            cancelBtn.hidden = !active;
        }
    }

    async function requestAdvance({ moduloId = null, advanceAll = false }) {
        if (!api.isAuthenticated) {
            window.location.href = 'login.html?next=aulas.html';
            return;
        }
        setFeedback(advanceAll ? 'Solicitando adiantamento de todos os módulos bônus...' : 'Solicitando adiantamento do módulo bônus...');
        try {
            const body = advanceAll ? { advance_all: true } : { modulo_id: moduloId };
            const { response, data } = await api.post('/api/v1/subscriptions/advance', body);

            if (!response.ok) {
                throw new Error(data?.message || 'Não foi possível solicitar o adiantamento.');
            }

            const payload = data.data;
            if (payload?.unlockedImmediately) {
                setFeedback('Módulos liberados! Recarregando suas aulas...', 'success');
                await loadSubscription();
                renderLesson();
                return;
            }
            if (payload?.init_point && isSafeHttpUrl(payload.init_point)) {
                setFeedback('Redirecionando para o pagamento...');
                window.location.href = payload.init_point;
                return;
            }
            setFeedback('Adiantamento solicitado. Aguarde a confirmação.', 'success');
        } catch (error) {
            setFeedback(error.message, 'error');
        }
    }

    async function cancelSubscription() {
        const confirmBtn = document.getElementById('btn-confirm-cancel');
        if (confirmBtn) confirmBtn.disabled = true;
        setFeedback('Processando cancelamento da assinatura...');
        try {
            const { response, data } = await api.post('/api/v1/subscriptions/cancel', {});
            if (!response.ok) {
                throw new Error(data?.message || 'Não foi possível cancelar a assinatura.');
            }
            setFeedback('Assinatura cancelada. Novas cobranças recorrentes foram interrompidas.', 'success');
            await loadSubscription();
            renderLesson();
        } catch (error) {
            setFeedback(error.message, 'error');
        } finally {
            if (confirmBtn) confirmBtn.disabled = false;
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

    async function loadAccountInfo(user) {
        const nameEl = document.getElementById('account-name');
        const emailEl = document.getElementById('account-email');
        const roleEl = document.getElementById('account-role');
        const mpEl = document.getElementById('account-mp-status');

        if (nameEl) nameEl.textContent = user.nome || '—';
        if (emailEl) emailEl.textContent = user.email || '—';
        if (roleEl) roleEl.textContent = user.role || 'aluno';

        if (mpEl) {
            try {
                const { response, data } = await api.get('/api/v1/auth/mercadopago/status');
                if (response.ok) {
                    mpEl.textContent = data?.data?.connected ? 'Conectado' : 'Não vinculado';
                } else {
                    mpEl.textContent = 'Não vinculado';
                }
            } catch {
                mpEl.textContent = 'Não verificado';
            }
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

            const role = user.role || 'aluno';
            if (['instrutor', 'admin'].includes(role)) {
                const navInst = document.getElementById('nav-instructor');
                if (navInst) navInst.hidden = false;
            }
            if (role === 'admin') {
                const navAdmin = document.getElementById('nav-admin');
                if (navAdmin) navAdmin.hidden = false;
            }
            loadAccountInfo(user);
        } else {
            document.getElementById('guest-panel').hidden = false;
            document.getElementById('btn-logout').hidden = true;
        }

        // Catálogo público: funciona mesmo sem login (mostra a estrutura do curso).
        try {
            const { response, data } = await api.get('/api/v1/courses/catalog');
            if (response.ok) catalog = data.data;
        } catch {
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
                const index = allLessons.findIndex(l => String(l.id) === String(saved));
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

    document.getElementById('btn-advance-all')?.addEventListener('click', () => {
        requestAdvance({ advanceAll: true });
    });

    document.getElementById('btn-cancel-subscription')?.addEventListener('click', () => {
        const box = document.getElementById('cancel-confirm-box');
        if (box) box.hidden = false;
    });

    document.getElementById('btn-abort-cancel')?.addEventListener('click', () => {
        const box = document.getElementById('cancel-confirm-box');
        if (box) box.hidden = true;
    });

    document.getElementById('btn-confirm-cancel')?.addEventListener('click', cancelSubscription);

    document.getElementById('change-password-form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        setFeedback('');
        const currentPassword = document.getElementById('current-password').value;
        const newPassword = document.getElementById('new-password').value;
        const confirmPassword = document.getElementById('confirm-new-password').value;

        if (!currentPassword || newPassword.length < 8) {
            setFeedback('Informe a senha atual e uma nova senha com pelo menos 8 caracteres.', 'error');
            return;
        }
        if (newPassword !== confirmPassword) {
            setFeedback('A confirmação da nova senha não confere.', 'error');
            return;
        }

        const btn = document.getElementById('btn-change-password');
        if (btn) btn.disabled = true;
        try {
            const { response, data } = await api.post('/api/v1/auth/change-password', {
                currentPassword,
                newPassword
            });
            if (!response.ok) {
                throw new Error(data?.message || 'Não foi possível atualizar a senha.');
            }
            api.clearSession();
            setFeedback('Senha atualizada com sucesso! Redirecionando para o login...', 'success');
            setTimeout(() => {
                window.location.href = 'login.html?next=aulas.html';
            }, 1200);
        } catch (error) {
            setFeedback(error.message, 'error');
        } finally {
            if (btn) btn.disabled = false;
        }
    });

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
