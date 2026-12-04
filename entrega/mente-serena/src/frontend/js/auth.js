(function () {
    'use strict';

    const api = globalThis.MenteSerenaApi;
    const card = document.querySelector('.auth-card');
    const feedback = document.getElementById('auth-feedback');
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');
    const forgotForm = document.getElementById('forgot-form');
    const resetForm = document.getElementById('reset-form');

    const panels = {
        login: loginForm,
        cadastro: document.getElementById('cadastro'),
        recuperar: document.getElementById('recuperar'),
        redefinir: document.getElementById('redefinir')
    };

    const formLabels = {
        login: 'Entrar na sua conta',
        cadastro: 'Criar conta',
        recuperar: 'Recuperar senha',
        redefinir: 'Criar nova senha'
    };

    let resetToken = null;

    function setFeedback(message, type = 'info') {
        if (!feedback) return;
        if (!message) {
            feedback.hidden = true;
            feedback.textContent = '';
            return;
        }
        const prefix = { error: 'Erro: ', success: 'Sucesso: ', info: '' }[type] || '';
        feedback.textContent = `${prefix}${message}`;
        feedback.className = `auth-feedback auth-feedback--${type}`;
        feedback.hidden = false;
        feedback.focus?.();
    }

    function showPanel(name) {
        Object.entries(panels).forEach(([key, element]) => {
            if (!element) return;
            element.hidden = key !== name;
        });
        const title = document.getElementById('auth-title');
        if (title) title.textContent = formLabels[name] || 'Entrar na sua conta';
        const firstInput = panels[name]?.querySelector('input');
        firstInput?.focus();
        history.replaceState(null, '', name === 'login' ? window.location.pathname : `#${name}`);
    }

    function setFieldError(inputId, message) {
        const input = document.getElementById(inputId);
        const error = document.getElementById(`${inputId}-error`);
        if (!input) return;
        input.setAttribute('aria-invalid', message ? 'true' : 'false');
        if (!error) return;
        error.textContent = message || '';
        error.hidden = !message;
    }

    function clearErrors() {
        ['login-email', 'login-password'].forEach(id => setFieldError(id, ''));
        setFeedback('');
    }

    function setLoading(button, isLoading, loadingText = 'Aguarde...') {
        if (!button) return;
        const textSpan = button.querySelector('.btn-text') || button;
        if (isLoading) {
            button.dataset.originalText = textSpan.textContent;
            textSpan.textContent = loadingText;
            button.disabled = true;
            button.setAttribute('aria-busy', 'true');
        } else {
            textSpan.textContent = button.dataset.originalText || textSpan.textContent;
            button.disabled = false;
            button.removeAttribute('aria-busy');
        }
    }

    function redirectAfterLogin(user) {
        const params = new URLSearchParams(window.location.search);
        const next = params.get('next');
        // Apenas caminhos internos são aceitos (evita redirecionamento aberto).
        if (next && /^[a-z0-9\-_.]+\.html(\?.*)?$/i.test(next)) {
            window.location.href = next;
            return;
        }
        window.location.href = user && user.role !== 'aluno' ? 'instrutor.html' : 'aulas.html';
    }

    // ── Login por e-mail ─────────────────────────────────────────────────────
    loginForm?.addEventListener('submit', async (event) => {
        event.preventDefault();
        clearErrors();

        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;
        const submit = document.getElementById('btn-login');

        let hasError = false;
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
            setFieldError('login-email', 'Informe um e-mail válido.');
            hasError = true;
        }
        if (!password) {
            setFieldError('login-password', 'Informe sua senha.');
            hasError = true;
        }
        if (hasError) return;

        setLoading(submit, true, 'Entrando...');
        try {
            const data = await api.login(email, password);
            setFeedback('Login realizado! Redirecionando...', 'success');
            redirectAfterLogin(data.user);
        } catch (error) {
            setFeedback(error.message, 'error');
            setFieldError('login-password', 'Verifique sua senha.');
        } finally {
            setLoading(submit, false);
        }
    });

    // ── Mostrar/ocultar senha ────────────────────────────────────────────────
    const toggle = document.getElementById('btn-toggle-password');
    const passwordInput = document.getElementById('login-password');
    toggle?.addEventListener('click', () => {
        const isPassword = passwordInput.type === 'password';
        passwordInput.type = isPassword ? 'text' : 'password';
        toggle.textContent = isPassword ? 'Ocultar' : 'Mostrar';
        toggle.setAttribute('aria-pressed', String(isPassword));
        toggle.setAttribute('aria-label', isPassword ? 'Ocultar senha' : 'Mostrar senha');
    });

    // ── Mercado Pago ─────────────────────────────────────────────────────────
    const mpButton = document.getElementById('btn-mp-login');
    mpButton?.addEventListener('click', async () => {
        setLoading(mpButton, true, 'Abrindo Mercado Pago...');
        try {
            await api.startMercadoPagoLogin();
        } catch (error) {
            setFeedback(error.message, 'error');
            document.getElementById('mp-unavailable').hidden = false;
            setLoading(mpButton, false);
        }
    });

    // ── Criar conta ──────────────────────────────────────────────────────────
    registerForm?.addEventListener('submit', async (event) => {
        event.preventDefault();
        setFeedback('');

        const nome = document.getElementById('register-name').value.trim();
        const email = document.getElementById('register-email').value.trim();
        const password = document.getElementById('register-password').value;
        const submit = registerForm.querySelector('button[type="submit"]');

        if (nome.length < 3) return setFeedback('Informe seu nome completo.', 'error');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return setFeedback('Informe um e-mail válido.', 'error');
        if (password.length < 8) return setFeedback('A senha precisa ter pelo menos 8 caracteres.', 'error');

        setLoading(submit, true, 'Criando conta...');
        try {
            const { response, data } = await api.post('/api/v1/auth/register', { nome, email, password });
            if (!response.ok) {
                setFeedback(data?.message || 'Não foi possível criar a conta.', 'error');
                return;
            }
            api.setAccessToken(data.data.accessToken);
            setFeedback('Conta criada! Redirecionando...', 'success');
            redirectAfterLogin(data.data.user);
        } catch (error) {
            setFeedback(error.message, 'error');
        } finally {
            setLoading(submit, false);
        }
    });

    // ── Recuperar senha ──────────────────────────────────────────────────────
    forgotForm?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const email = document.getElementById('forgot-email').value.trim();
        if (!email) return setFeedback('Informe seu e-mail.', 'error');

        const submit = forgotForm.querySelector('button[type="submit"]');
        setLoading(submit, true, 'Enviando...');
        try {
            const { response, data } = await api.post('/api/v1/auth/forgot-password', { email });
            if (!response.ok) {
                setFeedback(data?.message || 'Não foi possível enviar o link.', 'error');
                return;
            }
            const devUrl = data?.data?.devResetUrl;
            setFeedback(
                devUrl
                    ? `Link de teste (ambiente local): ${devUrl}`
                    : 'Se este e-mail existir, você receberá o link em instantes.',
                'success'
            );
        } catch (error) {
            setFeedback(error.message, 'error');
        } finally {
            setLoading(submit, false);
        }
    });

    // ── Redefinir senha ──────────────────────────────────────────────────────
    resetForm?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const password = document.getElementById('reset-password').value;
        if (password.length < 8) return setFeedback('A senha precisa ter pelo menos 8 caracteres.', 'error');

        const submit = resetForm.querySelector('button[type="submit"]');
        setLoading(submit, true, 'Salvando...');
        try {
            const { response, data } = await api.post('/api/v1/auth/reset-password', {
                token: resetToken,
                password
            });
            if (!response.ok) {
                setFeedback(data?.message || 'Não foi possível redefinir a senha.', 'error');
                return;
            }
            setFeedback('Senha redefinida! Você já pode entrar.', 'success');
            showPanel('login');
        } catch (error) {
            setFeedback(error.message, 'error');
        } finally {
            setLoading(submit, false);
        }
    });

    // ── Links internos ───────────────────────────────────────────────────────
    document.getElementById('link-forgot')?.addEventListener('click', (event) => {
        event.preventDefault();
        showPanel('recuperar');
    });
    document.getElementById('link-register')?.addEventListener('click', (event) => {
        event.preventDefault();
        showPanel('cadastro');
    });

    // ── Inicialização ────────────────────────────────────────────────────────
    async function init() {
        const params = new URLSearchParams(window.location.search);

        // Retorno do Mercado Pago
        if (params.get('login') === 'ok') {
            const restored = await api.restoreSession();
            if (restored) {
                setFeedback('Login com Mercado Pago concluído! Redirecionando...', 'success');
                redirectAfterLogin(api.user);
                return;
            }
            setFeedback('Não foi possível concluir o login. Tente novamente.', 'error');
        }

        const errorCode = params.get('erro');
        if (errorCode) {
            const messages = {
                acesso_negado: 'Você cancelou o acesso no Mercado Pago. Tente de novo ou entre com e-mail.',
                state_invalido: 'A sessão de login expirou. Tente novamente.',
                token_invalido: 'O Mercado Pago não devolveu um token válido. Tente novamente.',
                falha_login: 'Não foi possível concluir o login com Mercado Pago.'
            };
            setFeedback(messages[errorCode] || 'Não foi possível entrar.', 'error');
        }

        // Link de redefinição de senha
        const reset = params.get('reset');
        if (reset) {
            resetToken = reset;
            showPanel('redefinir');
            return;
        }

        if (window.location.hash === '#cadastro') return showPanel('cadastro');
        if (window.location.hash === '#recuperar') return showPanel('recuperar');

        // Já está logado? Vai direto para a área correta.
        const restored = await api.restoreSession();
        if (restored) {
            redirectAfterLogin(api.user);
            return;
        }

        // Verifica se o login com Mercado Pago está configurado no servidor.
        try {
            const { response, data } = await api.get('/api/v1/auth/mercadopago/start');
            if (response.status === 503) {
                // Sem OAuth configurado: esconde o bloco inteiro e o divisor,
                // para o cliente não ver um recurso que não funciona.
                document.getElementById('mp-login-block')?.setAttribute('hidden', '');
                document.getElementById('mp-divider')?.setAttribute('hidden', '');
            } else if (data?.data?.url) {
                document.getElementById('mp-hint').hidden = false;
            }
        } catch {
            // Silencioso: o usuário ainda pode entrar por e-mail.
        }
    }

    if (card) {
        init();
    }
})();
