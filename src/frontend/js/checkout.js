document.addEventListener('DOMContentLoaded', () => {
    const api = globalThis.MenteSerenaApi;

    const form = document.getElementById('checkout-form');
    const btnComprar = document.getElementById('btn-comprar');
    const btnGratis = document.getElementById('btn-gratis');
    const inputNome = document.getElementById('nome');
    const inputEmail = document.getElementById('email');
    const statusMsg = document.getElementById('mensagem-status');
    const spanVagas = document.getElementById('vagas-restantes');
    const radiosPlan = document.getElementsByName('plan');
    const btnComprarText = document.getElementById('btn-comprar-text');
    const trialDetails = document.getElementById('trial-details');

    const inputCupom = document.getElementById('cupom');
    const btnAplicarCupom = document.getElementById('btn-aplicar-cupom');
    const cupomStatus = document.getElementById('cupom-status');

    const radiosPagamento = document.getElementsByName('pagamento');

    let cupomValidado = null;
    let descontoAtual = 0;
    // ATENÇÃO: estes valores precisam ser idênticos a src/config/plans.js.
    // O backend é a fonte da verdade: se divergirem, o botão mostra um preço
    // e o Mercado Pago cobra outro. Duplicidade consciente — precisa de teste.
    const PRECOS = { trial: 0, mensal1: 30, mensal2: 40, mensal3: 60 };

    function getPrecoComDesconto(plano) {
        const base = PRECOS[plano] || 0;
        const valor = descontoAtual > 0
            ? base - (base * descontoAtual / 100)
            : base;
        // Formata no padrão brasileiro: R$ 30,00
        return valor.toFixed(2).replace('.', ',');
    }

    function updateButtonPrice() {
        const selectedPlan = Array.from(radiosPlan).find(r => r.checked)?.value;
        if (!selectedPlan) return;
        const preco = getPrecoComDesconto(selectedPlan);
        const isTrial = selectedPlan === 'trial';
        const label = isTrial
            ? 'Começar teste grátis — R$ 0 hoje'
            : descontoAtual > 0
                ? `Garantir Minha Vaga (R$ ${preco}) 🏷️ -${descontoAtual}%`
                : `Garantir Minha Vaga (R$ ${preco})`;
        btnComprarText.textContent = label;
        if (trialDetails) trialDetails.hidden = !isTrial;
        if (inputCupom) inputCupom.disabled = isTrial;
        if (btnAplicarCupom) btnAplicarCupom.disabled = isTrial;

        const creditCardRadio = Array.from(radiosPagamento || []).find(r => r.value === 'credit_card');
        Array.from(radiosPagamento || []).forEach(radio => {
            if (isTrial && (radio.value === 'pix' || radio.value === 'boleto')) {
                radio.disabled = true;
                if (radio.checked && creditCardRadio) {
                    creditCardRadio.checked = true;
                }
            } else {
                radio.disabled = false;
            }
        });
    }

    const urlParams = new URLSearchParams(window.location.search);
    const planFromUrl = urlParams.get('plan');
    if (planFromUrl) {
        const radio = Array.from(radiosPlan).find(r => r.value === planFromUrl);
        if (radio) {
            radio.checked = true;
        }
    }

    Array.from(radiosPlan).forEach(radio => {
        radio.addEventListener('change', updateButtonPrice);
    });

    updateButtonPrice();

    if (btnAplicarCupom) {
        btnAplicarCupom.addEventListener('click', async () => {
            const email = inputEmail.value.trim();
            const cupom = inputCupom?.value.trim();

            if (!email || !inputEmail.checkValidity()) {
                showCupomStatus('Informe seu e-mail antes de aplicar o cupom.', 'error');
                return;
            }
            if (!cupom) {
                showCupomStatus('Digite um código de cupom.', 'error');
                return;
            }

            btnAplicarCupom.disabled = true;
            btnAplicarCupom.textContent = 'Verificando...';

            try {
                const { response: res, data } = await api.post('/validar_cupom', { email, cupom });

                if (res.ok && data.valido) {
                    cupomValidado = data.cupom;
                    descontoAtual = data.desconto;
                    showCupomStatus(data.mensagem, 'success');
                    updateButtonPrice();
                } else {
                    cupomValidado = null;
                    descontoAtual = 0;
                    showCupomStatus(data.mensagem || 'Cupom inválido.', 'error');
                    updateButtonPrice();
                }
            } catch (err) {
                showCupomStatus(err.message || 'Erro ao verificar o cupom. Tente novamente.', 'error');
            } finally {
                btnAplicarCupom.disabled = false;
                btnAplicarCupom.textContent = 'Aplicar';
            }
        });
    }

    function showCupomStatus(msg, tipo) {
        if (!cupomStatus) return;
        cupomStatus.textContent = msg;
        cupomStatus.className = `cupom-status ${tipo}`;
        cupomStatus.hidden = false;
    }

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const nome = inputNome.value.trim();
        const email = inputEmail.value.trim();
        const selectedPlan = Array.from(radiosPlan).find(r => r.checked)?.value;
        const pagamento = Array.from(radiosPagamento || []).find(r => r.checked)?.value || 'todos';

        if (!nome) {
            showMessage('Por favor, informe seu nome completo.', 'error');
            inputNome.focus();
            return;
        }
        if (!email || !inputEmail.checkValidity()) {
            showMessage('Por favor, preencha um e-mail válido.', 'error');
            inputEmail.focus();
            return;
        }
        if (!selectedPlan) {
            showMessage('Por favor, selecione um plano.', 'error');
            return;
        }

        toggleLoading(btnComprar, true);
        hideMessage();
        let isRedirecting = false;

        try {
            const payload = {
                nome,
                email,
                plan: selectedPlan,
                pagamento,
                cupom: selectedPlan === 'trial' ? undefined : (cupomValidado || undefined),
            };

            const { response, data } = await api.post('/create_preference', payload);

            if (response.ok && data.init_point) {
                // Bloqueia redirecionamento relativo caso a API retorne apenas um hash/ID
                if (!/^https?:\/\//i.test(data.init_point)) {
                    console.error('[Checkout] URL de redirecionamento inválida:', data.init_point);
                    showMessage('Link de pagamento inválido retornado pelo servidor. Tente novamente.', 'error');
                    return;
                }
                if (data.order_id) {
                    sessionStorage.setItem('ms_order_id', data.order_id);
                    try {
                        localStorage.setItem('ms_last_order_id', data.order_id);
                        localStorage.setItem('ms_subscriber_email', email.toLowerCase());
                    } catch (_) { }
                }
                if (data.subscription_code) {
                    sessionStorage.setItem('ms_subscription_code', data.subscription_code);
                }

                isRedirecting = true;
                if (data.desconto_aplicado > 0) {
                    showMessage(`${data.cupom_mensagem} Redirecionando para o pagamento...`, 'success');
                    setTimeout(() => { window.location.href = data.init_point; }, 1500);
                } else {
                    window.location.href = data.init_point;
                }
            } else {
                showMessage(data.error || data.message || 'Erro ao gerar checkout. Tente novamente.', 'error');
            }

        } catch (error) {
            console.error('[Checkout] Erro no pagamento:', error);
            showMessage(error.message || 'Não foi possível conectar ao serviço de pagamento. Tente novamente.', 'error');
        } finally {
            if (!isRedirecting) {
                toggleLoading(btnComprar, false);
            }
        }
    });

    if (btnGratis) {
        btnGratis.addEventListener('click', async () => {
            const email = inputEmail.value.trim();

            if (!email || !inputEmail.checkValidity()) {
                showMessage('Por favor, preencha um e-mail válido para tentar a vaga grátis.', 'error');
                inputEmail.focus();
                return;
            }

            toggleLoading(btnGratis, true);
            hideMessage();

            try {
                const { response, data } = await api.post('/claim_free_spot', { email });

                if (response.ok) {
                    showMessage(data.message, 'success');

                    if (typeof data.vagas_restantes !== 'undefined') {
                        spanVagas.textContent = data.vagas_restantes;
                    }

                    btnGratis.disabled = true;
                    btnComprar.disabled = true;
                    inputNome.disabled = true;
                    inputEmail.disabled = true;

                } else {
                    showMessage(data.message || data.error, 'error');

                    if (response.status === 403) {
                        spanVagas.textContent = '0';
                        btnGratis.disabled = true;
                        btnGratis.querySelector('.btn-text').textContent = 'Vagas Esgotadas';
                    }
                }

            } catch (error) {
                console.error('[Checkout] Erro na vaga grátis:', error);
                showMessage(error.message || 'Falha ao comunicar com o servidor.', 'error');
            } finally {
                toggleLoading(btnGratis, false);
            }
        });
    }

    function toggleLoading(btn, isLoading) {
        const textSpan = btn.querySelector('.btn-text');
        btn.disabled = isLoading;
        if (isLoading) {
            textSpan.dataset.originalText = textSpan.textContent;
            textSpan.textContent = 'Processando...';
        } else {
            textSpan.textContent = textSpan.dataset.originalText || textSpan.textContent;
        }
    }

    function showMessage(text, type) {
        if (!statusMsg) return;
        statusMsg.textContent = text;
        statusMsg.className = `mensagem ${type}`;
        statusMsg.hidden = false;
    }

    function hideMessage() {
        if (!statusMsg) return;
        statusMsg.hidden = true;
    }
});