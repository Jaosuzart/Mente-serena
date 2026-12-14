(function () {
    'use strict';

    const api = globalThis.MenteSerenaApi;
    const feedback = document.getElementById('page-feedback');
    const modulesList = document.getElementById('modules-list');
    const lessonsList = document.getElementById('lessons-list');
    const lessonsHint = document.getElementById('lessons-hint');
    const moduleSelect = document.getElementById('lesson-module');
    const lessonForm = document.getElementById('lesson-form');
    const coursesList = document.getElementById('courses-list');

    let dashboard = null;
    let selectedModuleId = null;

    // ── Utilitários de UI ────────────────────────────────────────────────────
    function setFeedback(message, type = 'info') {
        if (!feedback) return;
        if (!message) {
            feedback.hidden = true;
            feedback.textContent = '';
            return;
        }
        const prefix = { error: 'Erro: ', success: 'Sucesso: ', info: '' }[type] || '';
        feedback.textContent = `${prefix}${message}`;
        feedback.className = `instrutor-feedback instrutor-feedback--${type}`;
        feedback.hidden = false;
    }

    function statusLabel(status) {
        const labels = {
            em_revisao: 'Em revisão',
            aprovada: 'Aprovada',
            publicada: 'Publicada'
        };
        return labels[status] || status;
    }

    function statusClass(status) {
        if (status === 'publicada') return 'instrutor-badge instrutor-badge--ok';
        if (status === 'aprovada') return 'instrutor-badge instrutor-badge--info';
        return 'instrutor-badge instrutor-badge--warn';
    }

    function formatDuration(seconds) {
        const total = Number(seconds) || 0;
        if (total <= 0) return 'sem duração';
        const minutes = Math.round(total / 60);
        return `${minutes} min`;
    }

    function setLoading(button, isLoading, text = 'Aguarde...') {
        if (!button) return;
        if (isLoading) {
            button.dataset.original = button.textContent;
            button.textContent = text;
            button.disabled = true;
            button.setAttribute('aria-busy', 'true');
        } else {
            button.textContent = button.dataset.original || button.textContent;
            button.disabled = false;
            button.removeAttribute('aria-busy');
        }
    }

    // ── Renderização ─────────────────────────────────────────────────────────
    function renderStats(data) {
        document.getElementById('stat-modulos').textContent = data.modulos ?? 0;
        document.getElementById('stat-aulas').textContent = data.aulas ?? 0;
        document.getElementById('stat-publicadas').textContent = data.publicadas ?? 0;
        document.getElementById('stat-revisao').textContent = data.emRevisao ?? 0;
    }

    function renderModules(modules) {
        if (!modulesList) return;

        if (!modules || modules.length === 0) {
            modulesList.innerHTML = '';
            const empty = document.createElement('p');
            empty.className = 'instrutor-empty-text';
            empty.textContent = 'Você ainda não possui módulos atribuídos. Fale com o administrador.';
            modulesList.appendChild(empty);
            return;
        }

        const fragment = document.createDocumentFragment();

        modules.forEach(module => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'instrutor-module';
            if (Number(module.id) === Number(selectedModuleId)) {
                button.classList.add('is-active');
                button.setAttribute('aria-current', 'true');
            }

            const title = document.createElement('span');
            title.className = 'instrutor-module__title';
            title.textContent = module.titulo;

            const meta = document.createElement('span');
            meta.className = 'instrutor-module__meta';
            const parts = [];
            if (module.cursoTitulo) parts.push(module.cursoTitulo);
            parts.push(`${module.totalAulas} aula(s)`);
            if (module.aulasEmRevisao > 0) parts.push(`${module.aulasEmRevisao} em revisão`);
            meta.textContent = parts.join(' · ');

            button.appendChild(title);
            button.appendChild(meta);
            button.addEventListener('click', () => loadLessons(module.id));

            fragment.appendChild(button);
        });

        modulesList.replaceChildren(fragment);
    }

    function renderModuleSelect(modules) {
        if (!moduleSelect) return;
        const current = moduleSelect.value;
        const fragment = document.createDocumentFragment();

        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = 'Selecione um módulo';
        fragment.appendChild(placeholder);

        (modules || []).forEach(module => {
            const option = document.createElement('option');
            option.value = String(module.id);
            option.textContent = module.cursoTitulo
                ? `${module.titulo} (${module.cursoTitulo})`
                : module.titulo;
            fragment.appendChild(option);
        });

        moduleSelect.replaceChildren(fragment);
        if (current) moduleSelect.value = current;
    }

    function renderLessons(lessons) {
        if (!lessonsList) return;

        if (!lessons || lessons.length === 0) {
            lessonsList.innerHTML = '';
            const empty = document.createElement('p');
            empty.className = 'instrutor-empty-text';
            empty.textContent = 'Nenhuma aula cadastrada neste módulo ainda.';
            lessonsList.appendChild(empty);
            return;
        }

        const fragment = document.createDocumentFragment();

        lessons
            .slice()
            .sort((a, b) => (a.ordem - b.ordem) || (a.id - b.id))
            .forEach(lesson => {
                const item = document.createElement('article');
                item.className = 'instrutor-lesson';

                const head = document.createElement('div');
                head.className = 'instrutor-lesson__head';

                const title = document.createElement('h3');
                title.className = 'instrutor-lesson__title';
                title.textContent = `${lesson.ordem}. ${lesson.titulo}`;

                const badge = document.createElement('span');
                badge.className = statusClass(lesson.status);
                badge.textContent = statusLabel(lesson.status);

                head.appendChild(title);
                head.appendChild(badge);

                const meta = document.createElement('p');
                meta.className = 'instrutor-lesson__meta';
                const metaParts = [formatDuration(lesson.duracaoSegundos)];
                if (lesson.videoUrl) metaParts.push('vídeo anexado');
                if (lesson.materialApoioUrl) metaParts.push('material anexado');
                meta.textContent = metaParts.join(' · ');

                const actions = document.createElement('div');
                actions.className = 'instrutor-lesson__actions';

                const editBtn = document.createElement('button');
                editBtn.type = 'button';
                editBtn.className = 'instrutor-btn instrutor-btn--small';
                editBtn.textContent = 'Editar título';
                editBtn.addEventListener('click', () => editLesson(lesson));

                const deleteBtn = document.createElement('button');
                deleteBtn.type = 'button';
                deleteBtn.className = 'instrutor-btn instrutor-btn--small instrutor-btn--danger';
                deleteBtn.textContent = 'Remover';
                deleteBtn.disabled = lesson.status === 'publicada';
                if (lesson.status === 'publicada') {
                    deleteBtn.title = 'Aulas publicadas só podem ser removidas pelo administrador.';
                }
                deleteBtn.addEventListener('click', () => deleteLesson(lesson));

                actions.appendChild(editBtn);
                actions.appendChild(deleteBtn);

                item.appendChild(head);
                item.appendChild(meta);
                item.appendChild(actions);
                fragment.appendChild(item);
            });

        lessonsList.replaceChildren(fragment);
    }

    function renderCourses(courses) {
        if (!coursesList) return;
        coursesList.innerHTML = '';

        if (!courses || courses.length === 0) {
            const li = document.createElement('li');
            li.className = 'instrutor-empty-text';
            li.textContent = 'Nenhum curso cadastrado no banco ainda.';
            coursesList.appendChild(li);
            return;
        }

        const fragment = document.createDocumentFragment();
        courses.forEach(course => {
            const li = document.createElement('li');
            li.className = 'instrutor-course';

            const name = document.createElement('span');
            name.textContent = course.titulo;

            const badge = document.createElement('span');
            badge.className = course.status === 'publicado'
                ? 'instrutor-badge instrutor-badge--ok'
                : 'instrutor-badge instrutor-badge--warn';
            badge.textContent = course.status;

            li.appendChild(name);
            li.appendChild(badge);
            fragment.appendChild(li);
        });
        coursesList.replaceChildren(fragment);
    }

    // ── Carregamento de dados ────────────────────────────────────────────────
    async function loadDashboard() {
        const { response, data } = await api.get('/api/v1/instructor/courses/dashboard');
        if (!response.ok) {
            throw new Error(data?.message || 'Não foi possível carregar seus dados.');
        }
        dashboard = data.data;
        renderStats(dashboard);
        renderModules(dashboard.modulos);
        renderModuleSelect(dashboard.modulos);
        return dashboard;
    }

    async function loadLessons(moduloId) {
        selectedModuleId = Number(moduloId);
        renderModules(dashboard?.modulos || []);
        if (moduleSelect) moduleSelect.value = String(moduloId);

        const module = (dashboard?.modulos || []).find(m => Number(m.id) === selectedModuleId);
        if (lessonsHint && module) lessonsHint.textContent = `Módulo: ${module.titulo}`;

        try {
            const { response, data } = await api.get(`/api/v1/instructor/courses/modules/${moduloId}/lessons`);
            if (!response.ok) {
                throw new Error(data?.message || 'Não foi possível carregar as aulas.');
            }
            renderLessons(data.data);
        } catch (error) {
            setFeedback(error.message, 'error');
            renderLessons([]);
        }
    }

    async function loadCourses() {
        try {
            const { response, data } = await api.get('/api/v1/instructor/courses/courses');
            if (response.ok) renderCourses(data.data);
        } catch {
            renderCourses([]);
        }
    }

    // ── Ações ────────────────────────────────────────────────────────────────
    async function editLesson(lesson) {
        const novoTitulo = window.prompt('Novo título da aula:', lesson.titulo);
        if (novoTitulo === null) return;

        const titulo = novoTitulo.trim();
        if (titulo.length < 3) {
            setFeedback('O título precisa ter pelo menos 3 caracteres.', 'error');
            return;
        }

        try {
            const { response, data } = await api.patch(`/api/v1/instructor/courses/lessons/${lesson.id}`, { titulo });
            if (!response.ok) {
                throw new Error(data?.message || 'Não foi possível editar a aula.');
            }
            setFeedback('Aula atualizada. Se estava publicada, voltou para revisão.', 'success');
            await Promise.all([loadDashboard(), loadLessons(selectedModuleId)]);
        } catch (error) {
            setFeedback(error.message, 'error');
        }
    }

    async function deleteLesson(lesson) {
        const confirmed = window.confirm(`Remover a aula "${lesson.titulo}"? Esta ação não pode ser desfeita.`);
        if (!confirmed) return;

        try {
            const { response, data } = await api.delete(`/api/v1/instructor/courses/lessons/${lesson.id}`);
            if (!response.ok) {
                throw new Error(data?.message || 'Não foi possível remover a aula.');
            }
            setFeedback('Aula removida.', 'success');
            await Promise.all([loadDashboard(), loadLessons(selectedModuleId)]);
        } catch (error) {
            setFeedback(error.message, 'error');
        }
    }

    lessonForm?.addEventListener('submit', async (event) => {
        event.preventDefault();
        setFeedback('');

        const moduloId = moduleSelect?.value;
        const titulo = document.getElementById('lesson-title').value.trim();
        const videoUrl = document.getElementById('lesson-video').value.trim();
        const materialApoioUrl = document.getElementById('lesson-material').value.trim();
        const minutos = Number(document.getElementById('lesson-duration').value || 0);
        const ordem = Number(document.getElementById('lesson-order').value || 1);

        if (!moduloId) {
            setFeedback('Selecione o módulo da aula.', 'error');
            moduleSelect?.focus();
            return;
        }
        if (titulo.length < 3) {
            setFeedback('Informe um título com pelo menos 3 caracteres.', 'error');
            document.getElementById('lesson-title').focus();
            return;
        }

        const submit = document.getElementById('btn-save-lesson');
        setLoading(submit, true, 'Enviando...');

        try {
            const { response, data } = await api.post('/api/v1/instructor/courses/lessons', {
                moduloId: Number(moduloId),
                titulo,
                videoUrl,
                materialApoioUrl,
                duracaoSegundos: Math.round(minutos * 60),
                ordem
            });

            if (!response.ok) {
                throw new Error(data?.message || 'Não foi possível enviar a aula.');
            }

            setFeedback('Aula enviada para revisão do administrador.', 'success');
            lessonForm.reset();
            if (moduleSelect) moduleSelect.value = String(moduloId);
            await loadDashboard();
            await loadLessons(moduloId);
        } catch (error) {
            setFeedback(error.message, 'error');
        } finally {
            setLoading(submit, false);
        }
    });

    document.getElementById('btn-refresh')?.addEventListener('click', async () => {
        setFeedback('Atualizando dados...');
        try {
            await loadDashboard();
            if (selectedModuleId) await loadLessons(selectedModuleId);
            setFeedback('Dados atualizados.', 'success');
        } catch (error) {
            setFeedback(error.message, 'error');
        }
    });

    document.getElementById('btn-logout')?.addEventListener('click', async () => {
        await api.logout();
        window.location.href = 'login.html';
    });

    // ── Inicialização ────────────────────────────────────────────────────────
    async function init() {
        const authenticated = await api.restoreSession();
        if (!authenticated) {
            window.location.href = 'login.html?next=instrutor.html';
            return;
        }

        const user = api.user || {};
        const role = user.role || 'aluno';

        document.getElementById('user-name').textContent = user.nome || user.email || 'Usuário';
        document.getElementById('user-role').textContent = role;

        if (!['admin', 'instrutor'].includes(role)) {
            document.getElementById('access-denied').hidden = false;
            return;
        }

        if (role === 'admin') {
            const adminNav = document.getElementById('nav-admin');
            if (adminNav) adminNav.hidden = false;
        }

        document.getElementById('panel-content').hidden = false;
        document.getElementById('panel-greeting').textContent =
            `Olá, ${user.nome || 'instrutor'}! Gerencie seus módulos e envie aulas para revisão.`;

        try {
            await loadDashboard();
            await loadCourses();
            const first = dashboard?.modulos?.[0];
            if (first) await loadLessons(first.id);
        } catch (error) {
            setFeedback(error.message, 'error');
        }
    }

    init();
})();
