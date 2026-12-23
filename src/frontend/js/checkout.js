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

    // Planos vindos da API (GET /api/v1/subscriptions/plans), que é a fonte
    // única de verdade dos preços. O objeto abaixo é apenas reserva para o
    // caso de a chamada falhar: sem preço não há como montar o botão.
    let planos = {
        trial: { price: 0 },
        mensal1: { price: 30 },
        mensal2: { price: 40 },
        mensal3: { price: 60 },
        bimestral1: { price: 54 },
        trimestral1: { price: 81 },
        anual1: { price: 300 },
    };

    function precoDoPlano(plano) {
        const definicao = planos[plano];
        const preco = Number(definicao && definicao.price);
        if (Number.isFinite(preco)) return preco;
        return 0;
    }

    async function carregarPlanos() {
        try {
            const { response, data } = await api.get('/api/v1/subscriptions/plans');
            if (!response.ok) return;

            const lista = Array.isArray(data?.plans) ? data.plans : data?.data?.plans;
            if (!Array.isArray(lista) || lista.length === 0) return;

            const atualizado = {};
            for (const plano of lista) {
                if (!plano || !plano.id) continue;
                atualizado[plano.id] = {
                    price: Number(plano.price) || 0,
                    name: plano.name || plano.id,
                };
            }

            // Só substitui se todos os planos usados na tela vieram da API.
            if (atualizado.trial && atualizado.mensal1) {
                planos = atualizado;
                updateButtonPrice();
                sincronizarRotulosDosPlanos();
            }
        } catch (_) {
            // Mantém os valores de reserva: o checkout continua funcionando.
        }
    }

    /**
     * Reescreve o texto "R$ 30,00" dos rótulos dos planos com o preço oficial.
     * Evita que o HTML e a cobrança divirjam quando o preço mudar no backend.
     */
    function sincronizarRotulosDosPlanos() {
        for (const radio of radiosPlan) {
            const label = document.querySelector(`label[for="${radio.id}"]`);
            if (!label) continue;

            const preco = precoDoPlano(radio.value);
            if (!Number.isFinite(preco) || preco <= 0) continue;

            const formatado = preco.toFixed(2).replace('.', ',');
            label.innerHTML = label.innerHTML.replace(/R\$\s*\d+(?:,\d{2})?/, `R$ ${formatado}`);
        }
    }

    function getPrecoComDesconto(plano) {
        const base = precoDoPlano(plano);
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
    // Atualiza os preços exibidos com o catálogo oficial da API.
    carregarPlanos();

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
                        sessionStorage.setItem('ms_order_email', email.toLowerCase());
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