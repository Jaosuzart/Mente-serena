(function () {
    'use strict';

    const api = globalThis.MenteSerenaApi;
    const form = document.getElementById('contact-form');
    const feedback = document.getElementById('contact-feedback');
    const submitButton = document.getElementById('btn-send');

    function setFeedback(message, type = 'info') {
        if (!feedback) return;
        if (!message) {
            feedback.hidden = true;
            return;
        }
        const prefix = { error: 'Erro: ', success: 'Sucesso: ' }[type] || '';
        feedback.textContent = `${prefix}${message}`;
        feedback.className = `pagina-feedback pagina-feedback--${type}`;
        feedback.hidden = false;
        feedback.focus?.();
    }

    function setLoading(isLoading) {
        if (!submitButton) return;
        const text = submitButton.querySelector('.btn-text') || submitButton;
        if (isLoading) {
            submitButton.dataset.original = text.textContent;
            text.textContent = 'Enviando...';
            submitButton.disabled = true;
            submitButton.setAttribute('aria-busy', 'true');
        } else {
            text.textContent = submitButton.dataset.original || 'Enviar mensagem';
            submitButton.disabled = false;
            submitButton.removeAttribute('aria-busy');
        }
    }

    form?.addEventListener('submit', async (event) => {
        event.preventDefault();
        setFeedback('');

        const nome = document.getElementById('nome').value.trim();
        const email = document.getElementById('email').value.trim();
        const assunto = document.getElementById('assunto').value;
        const mensagem = document.getElementById('mensagem').value.trim();
        const website = document.getElementById('website')?.value || '';

        if (nome.length < 3) {
            setFeedback('Informe seu nome completo.', 'error');
            document.getElementById('nome').focus();
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
            setFeedback('Informe um e-mail válido.', 'error');
            document.getElementById('email').focus();
            return;
        }
        if (!assunto) {
            setFeedback('Selecione o motivo do contato.', 'error');
            document.getElementById('assunto').focus();
            return;
        }
        if (mensagem.length < 10) {
            setFeedback('Escreva uma mensagem com pelo menos 10 caracteres.', 'error');
            document.getElementById('mensagem').focus();
            return;
        }

        setLoading(true);
        try {
            const { response, data } = await api.post('/api/v1/contact', {
                nome,
                email,
                assunto,
                mensagem,
                website
            });

            if (!response.ok) {
                throw new Error(data?.message || 'Não foi possível enviar sua mensagem.');
            }

            setFeedback(data?.message || 'Mensagem enviada! Responderemos em até 2 dias úteis.', 'success');
            form.reset();
        } catch (error) {
            setFeedback(error.message, 'error');
        } finally {
            setLoading(false);
        }
    });
})();
