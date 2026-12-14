(function () {
    'use strict';

    const api = globalThis.MenteSerenaApi;
    const feedback = document.getElementById('page-feedback');

    let courses = [];
    let instructors = [];
    let allLessons = [];

    function setFeedback(message, type = 'info') {
        if (!feedback) return;
        if (!message) {
            feedback.hidden = true;
            feedback.textContent = '';
            return;
        }
        const prefix = { error: 'Erro: ', success: 'Sucesso: ', info: '' }[type] || '';
        feedback.textContent = `${prefix}${message}`;
        feedback.className = `admin-feedback admin-feedback--${type}`;
        feedback.hidden = false;
    }

    function slugify(value) {
        return String(value || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 100);
    }

    function statusBadgeClass(status) {
        if (status === 'publicada' || status === 'publicado') return 'admin-badge admin-badge--ok';
        if (status === 'aprovada') return 'admin-badge admin-badge--info';
        return 'admin-badge admin-badge--warn';
    }

    function statusLabel(status) {
        return {
            em_revisao: 'Em revisão',
            aprovada: 'Aprovada',
            publicada: 'Publicada',
            rascunho: 'Rascunho',
            publicado: 'Publicado',
            arquivado: 'Arquivado'
        }[status] || status;
    }

    function formatDateTime(value) {
        if (!value) return '—';
        const d = new Date(value);
        if (Number.isNaN(d.getTime())) return String(value);
        return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    }

    function renderStats() {
        const publishedCourses = courses.filter(c => c.status === 'publicado').length;
        const pendingLessons = allLessons.filter(l => l.status === 'em_revisao').length;
        const publishedLessons = allLessons.filter(l => l.status === 'publicada').length;

        document.getElementById('stat-courses').textContent = courses.length;
        document.getElementById('stat-published-courses').textContent = publishedCourses;
        document.getElementById('stat-pending-lessons').textContent = pendingLessons;
        document.getElementById('stat-published-lessons').textContent = publishedLessons;
    }

    function populateSelects() {
        const courseSelects = [
            document.getElementById('module-course'),
            document.getElementById('assign-course')
        ];
        courseSelects.forEach(select => {
            if (!select) return;
            const prev = select.value;
            select.replaceChildren();
            const def = document.createElement('option');
            def.value = '';
            def.textContent = 'Selecione um curso';
            select.appendChild(def);
            courses.forEach(course => {
                const opt = document.createElement('option');
                opt.value = String(course.id);
                opt.textContent = `${course.titulo} (${statusLabel(course.status)})`;
                select.appendChild(opt);
            });
            if (prev) select.value = prev;
        });

        const instSelects = [
            document.getElementById('module-instructor'),
            document.getElementById('assign-instructor')
        ];
        instSelects.forEach(select => {
            if (!select) return;
            const prev = select.value;
            select.replaceChildren();
            const def = document.createElement('option');
            def.value = '';
            def.textContent = 'Selecione um instrutor';
            select.appendChild(def);
            instructors.forEach(inst => {
                const opt = document.createElement('option');
                opt.value = String(inst.id);
                opt.textContent = `${inst.nome} (${inst.role})`;
                select.appendChild(opt);
            });
            if (prev) select.value = prev;
        });
    }

    function renderLessonsQueue() {
        const container = document.getElementById('lessons-queue');
        if (!container) return;

        const filter = document.getElementById('lesson-status-filter')?.value || '';
        const list = filter ? allLessons.filter(l => l.status === filter) : allLessons;

        if (list.length === 0) {
            const p = document.createElement('p');
            p.className = 'admin-empty-text';
            p.textContent = filter === 'em_revisao'
                ? 'Nenhuma aula aguardando revisão no momento.'
                : 'Nenhuma aula encontrada para este filtro.';
            container.replaceChildren(p);
            return;
        }

        const fragment = document.createDocumentFragment();
        list.forEach(lesson => {
            const card = document.createElement('article');
            card.className = 'admin-item';

            const top = document.createElement('div');
            top.className = 'admin-item__top';

            const title = document.createElement('span');
            title.className = 'admin-item__title';
            title.textContent = lesson.titulo;

            const badge = document.createElement('span');
            badge.className = statusBadgeClass(lesson.status);
            badge.textContent = statusLabel(lesson.status);

            top.appendChild(title);
            top.appendChild(badge);

            const meta = document.createElement('p');
            meta.className = 'admin-item__meta';
            const min = Math.round((Number(lesson.duracao_segundos) || 0) / 60);
            meta.textContent = `${lesson.curso_titulo} · ${lesson.modulo_titulo} · Prof. ${lesson.instrutor_nome || 'Equipe'} · ${min > 0 ? `${min} min` : 'sem duração'}`;

            const actions = document.createElement('div');
            actions.className = 'admin-item__actions';

            if (lesson.status !== 'publicada') {
                const pubBtn = document.createElement('button');
                pubBtn.type = 'button';
                pubBtn.className = 'admin-btn admin-btn--sm admin-btn--primary';
                pubBtn.textContent = 'Publicar aula';
                pubBtn.addEventListener('click', () => reviewLesson(lesson.id, 'publicada'));
                actions.appendChild(pubBtn);
            }
            if (lesson.status === 'em_revisao') {
                const appBtn = document.createElement('button');
                appBtn.type = 'button';
                appBtn.className = 'admin-btn admin-btn--sm admin-btn--secondary';
                appBtn.textContent = 'Aprovar';
                appBtn.addEventListener('click', () => reviewLesson(lesson.id, 'aprovada'));
                actions.appendChild(appBtn);
            }
            if (lesson.status !== 'em_revisao') {
                const revBtn = document.createElement('button');
                revBtn.type = 'button';
                revBtn.className = 'admin-btn admin-btn--sm admin-btn--ghost';
                revBtn.textContent = 'Voltar p/ revisão';
                revBtn.addEventListener('click', () => reviewLesson(lesson.id, 'em_revisao'));
                actions.appendChild(revBtn);
            }
            if (lesson.video_url && /^https?:\/\//i.test(lesson.video_url)) {
                const link = document.createElement('a');
                link.href = lesson.video_url;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                link.className = 'admin-btn admin-btn--sm admin-btn--ghost';
                link.textContent = 'Ver vídeo';
                actions.appendChild(link);
            }

            card.appendChild(top);
            card.appendChild(meta);
            card.appendChild(actions);
            fragment.appendChild(card);
        });

        container.replaceChildren(fragment);
    }

    function renderCourses() {
        const container = document.getElementById('courses-list');
        if (!container) return;

        if (courses.length === 0) {
            const p = document.createElement('p');
            p.className = 'admin-empty-text';
            p.textContent = 'Nenhum curso cadastrado ainda.';
            container.replaceChildren(p);
            return;
        }

        const fragment = document.createDocumentFragment();
        courses.forEach(course => {
            const card = document.createElement('article');
            card.className = 'admin-item';

            const top = document.createElement('div');
            top.className = 'admin-item__top';

            const title = document.createElement('span');
            title.className = 'admin-item__title';
            title.textContent = course.titulo;

            const badge = document.createElement('span');
            badge.className = statusBadgeClass(course.status);
            badge.textContent = statusLabel(course.status);

            top.appendChild(title);
            top.appendChild(badge);

            const meta = document.createElement('p');
            meta.className = 'admin-item__meta';
            const names = Array.isArray(course.instrutores) && course.instrutores.length > 0
                ? course.instrutores.map(i => i.nome).join(', ')
                : 'sem instrutores vinculados';
            meta.textContent = `/${course.slug} · ${course.categoria || 'Geral'} · ${course.total_modulos || 0} módulos · Docentes: ${names}`;

            const actions = document.createElement('div');
            actions.className = 'admin-item__actions';

            const select = document.createElement('select');
            select.className = 'admin-item__select';
            select.setAttribute('aria-label', `Alterar status do curso ${course.titulo}`);
            ['rascunho', 'publicado', 'arquivado'].forEach(st => {
                const opt = document.createElement('option');
                opt.value = st;
                opt.textContent = statusLabel(st);
                if (course.status === st) opt.selected = true;
                select.appendChild(opt);
            });

            const saveBtn = document.createElement('button');
            saveBtn.type = 'button';
            saveBtn.className = 'admin-btn admin-btn--sm admin-btn--secondary';
            saveBtn.textContent = 'Aplicar status';
            saveBtn.addEventListener('click', () => updateCourseStatus(course.id, select.value));

            actions.appendChild(select);
            actions.appendChild(saveBtn);

            card.appendChild(top);
            card.appendChild(meta);
            card.appendChild(actions);
            fragment.appendChild(card);
        });

        container.replaceChildren(fragment);
    }

    function renderAuditLogs(logs) {
        const container = document.getElementById('audit-list');
        if (!container) return;

        if (!Array.isArray(logs) || logs.length === 0) {
            const p = document.createElement('p');
            p.className = 'admin-empty-text';
            p.textContent = 'Nenhuma atividade registrada recentemente.';
            container.replaceChildren(p);
            return;
        }

        const fragment = document.createDocumentFragment();
        logs.slice(0, 25).forEach(entry => {
            const row = document.createElement('div');
            row.className = 'admin-audit__row';

            const left = document.createElement('span');
            left.className = 'admin-audit__action';
            left.textContent = `${entry.acao} · ${entry.usuario_nome || entry.usuario_email || 'Sistema'}`;

            const right = document.createElement('span');
            right.className = 'admin-audit__detail';
            right.textContent = formatDateTime(entry.created_at);

            row.appendChild(left);
            row.appendChild(right);
            fragment.appendChild(row);
        });

        container.replaceChildren(fragment);
    }

    // ── Ações API ────────────────────────────────────────────────────────────
    async function loadAll() {
        const [coursesRes, instRes, lessonsRes, auditRes] = await Promise.all([
            api.get('/api/v1/admin/courses'),
            api.get('/api/v1/admin/courses/instructors'),
            api.get('/api/v1/admin/courses/lessons'),
            api.get('/api/v1/admin/courses/audit-logs?limit=25')
        ]);

        if (!coursesRes.response.ok) {
            throw new Error(coursesRes.data?.message || 'Erro ao carregar dados administrativos.');
        }

        courses = Array.isArray(coursesRes.data?.data) ? coursesRes.data.data : [];
        instructors = instRes.response.ok && Array.isArray(instRes.data?.data) ? instRes.data.data : [];
        allLessons = lessonsRes.response.ok && Array.isArray(lessonsRes.data?.data) ? lessonsRes.data.data : [];
        const logs = auditRes.response.ok && Array.isArray(auditRes.data?.data) ? auditRes.data.data : [];

        renderStats();
        populateSelects();
        renderLessonsQueue();
        renderCourses();
        renderAuditLogs(logs);
    }

    async function reviewLesson(lessonId, status) {
        setFeedback('Atualizando status da aula...');
        try {
            const { response, data } = await api.patch(`/api/v1/admin/courses/lessons/${lessonId}/review`, { status });
            if (!response.ok) throw new Error(data?.message || 'Não foi possível revisar a aula.');
            setFeedback(`Aula atualizada para "${statusLabel(status)}".`, 'success');
            await loadAll();
        } catch (error) {
            setFeedback(error.message, 'error');
        }
    }

    async function updateCourseStatus(courseId, status) {
        setFeedback('Atualizando status do curso...');
        try {
            const { response, data } = await api.patch(`/api/v1/admin/courses/${courseId}/status`, { status });
            if (!response.ok) throw new Error(data?.message || 'Não foi possível alterar o status do curso.');
            setFeedback(`Curso atualizado para "${statusLabel(status)}".`, 'success');
            await loadAll();
        } catch (error) {
            setFeedback(error.message, 'error');
        }
    }

    // ── Eventos de formulários ───────────────────────────────────────────────
    const courseTitleInput = document.getElementById('course-title');
    const courseSlugInput = document.getElementById('course-slug');
    let slugEditedManually = false;

    courseSlugInput?.addEventListener('input', () => {
        slugEditedManually = courseSlugInput.value.trim().length > 0;
    });
    courseTitleInput?.addEventListener('input', () => {
        if (!slugEditedManually && courseSlugInput) {
            courseSlugInput.value = slugify(courseTitleInput.value);
        }
    });

    document.getElementById('course-form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        setFeedback('');
        const titulo = courseTitleInput.value.trim();
        const slug = slugify(courseSlugInput.value);
        const categoria = document.getElementById('course-category').value.trim();
        const status = document.getElementById('course-status').value;
        const descricao = document.getElementById('course-desc').value.trim();

        if (titulo.length < 3 || slug.length < 3 || !categoria) {
            setFeedback('Preencha título, slug e categoria do curso.', 'error');
            return;
        }

        const btn = document.getElementById('btn-create-course');
        btn.disabled = true;
        try {
            const { response, data } = await api.post('/api/v1/admin/courses', {
                titulo, slug, categoria, status, descricao
            });
            if (!response.ok) throw new Error(data?.message || 'Não foi possível criar o curso.');
            setFeedback('Curso criado com sucesso.', 'success');
            event.target.reset();
            slugEditedManually = false;
            await loadAll();
        } catch (error) {
            setFeedback(error.message, 'error');
        } finally {
            btn.disabled = false;
        }
    });

    document.getElementById('module-form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        setFeedback('');
        const cursoId = document.getElementById('module-course').value;
        const instrutorId = document.getElementById('module-instructor').value;
        const titulo = document.getElementById('module-title').value.trim();
        const ordem = Number(document.getElementById('module-order').value || 1);

        if (!cursoId || !instrutorId || titulo.length < 3) {
            setFeedback('Selecione o curso, o instrutor e informe o título do módulo.', 'error');
            return;
        }

        const btn = document.getElementById('btn-create-module');
        btn.disabled = true;
        try {
            const { response, data } = await api.post(`/api/v1/admin/courses/${cursoId}/modules`, {
                instrutorId: Number(instrutorId),
                titulo,
                ordem
            });
            if (!response.ok) throw new Error(data?.message || 'Não foi possível criar o módulo.');
            setFeedback('Módulo criado e atribuído ao instrutor.', 'success');
            event.target.reset();
            await loadAll();
        } catch (error) {
            setFeedback(error.message, 'error');
        } finally {
            btn.disabled = false;
        }
    });

    document.getElementById('instructor-form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        setFeedback('');
        const cursoId = document.getElementById('assign-course').value;
        const instrutorId = document.getElementById('assign-instructor').value;
        const tipoDocente = document.getElementById('assign-role').value;
        const bioEspecifica = document.getElementById('assign-bio').value.trim();

        if (!cursoId || !instrutorId) {
            setFeedback('Selecione o curso e o instrutor.', 'error');
            return;
        }

        const btn = document.getElementById('btn-assign-instructor');
        btn.disabled = true;
        try {
            const { response, data } = await api.post(`/api/v1/admin/courses/${cursoId}/instructors`, {
                instrutorId: Number(instrutorId),
                tipoDocente,
                bioEspecifica
            });
            if (!response.ok) throw new Error(data?.message || 'Não foi possível vincular o instrutor.');
            setFeedback('Instrutor vinculado ao curso com sucesso.', 'success');
            event.target.reset();
            await loadAll();
        } catch (error) {
            setFeedback(error.message, 'error');
        } finally {
            btn.disabled = false;
        }
    });

    document.getElementById('lesson-status-filter')?.addEventListener('change', renderLessonsQueue);
    document.getElementById('btn-refresh')?.addEventListener('click', async () => {
        setFeedback('Atualizando dados...');
        try {
            await loadAll();
            setFeedback('Painel atualizado.', 'success');
        } catch (error) {
            setFeedback(error.message, 'error');
        }
    });
    document.getElementById('btn-logout')?.addEventListener('click', async () => {
        await api.logout();
        window.location.href = 'login.html';
    });

    async function init() {
        const authenticated = await api.restoreSession();
        if (!authenticated) {
            window.location.href = 'login.html?next=admin.html';
            return;
        }

        const user = api.user || {};
        const role = user.role || 'aluno';
        document.getElementById('admin-user-name').textContent = user.nome || user.email || 'Usuário';
        document.getElementById('admin-user-role').textContent = role;

        if (role !== 'admin') {
            document.getElementById('access-denied').hidden = false;
            return;
        }

        document.getElementById('panel-content').hidden = false;
        try {
            await loadAll();
        } catch (error) {
            setFeedback(error.message, 'error');
        }
    }

    init();
})();
