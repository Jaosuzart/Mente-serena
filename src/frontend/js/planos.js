/**
 * Tabela comparativa de planos da página inicial.
 *
 * Os preços NUNCA são escritos no HTML: vêm de GET /api/v1/subscriptions/plans
 * (fonte única de verdade em src/config/plans.js). Se a chamada falhar, a
 * tabela simplesmente não aparece e os cards estáticos continuam valendo.
 */
(() => {
    'use strict';

    const PLANOS_MENSAAIS = ['trial', 'mensal1', 'mensal2', 'mensal3'];
    const PLANOS_PERIODO = ['bimestral1', 'trimestral1', 'anual1'];

    /** Formata 30 -> "R$ 30" e 25.5 -> "R$ 25,50". */
    function formatarPreco(valor) {
        const numero = Number(valor);
        if (!Number.isFinite(numero)) return '—';
        const inteiro = Number.isInteger(numero);
        return `R$ ${numero.toFixed(inteiro ? 0 : 2).replace('.', ',')}`;
    }

    function textoBonus(plano) {
        const total = Array.isArray(plano.bonusModulesIncluded) ? plano.bonusModulesIncluded.length : 0;
        if (plano.adiantamentoIncluso) {
            return `Todos os ${total || 5} módulos bônus liberados na hora`;
        }
        if (total > 0) {
            return `${total} módulo(s) bônus antecipado(s)`;
        }
        const intervalo = Number(plano.scheduledBonusIntervalDays);
        if (Number.isFinite(intervalo) && intervalo > 0) {
            return `Módulos bônus liberados a cada ${intervalo} dias`;
        }
        return 'Módulos bônus por adiantamento';
    }

    function textoPrecoMensal(plano) {
        if (plano.id === 'trial') {
            const dias = Number(plano.trialDays) || 15;
            return {
                destaque: 'R$ 0',
                detalhe: `${dias} dias grátis, depois ${formatarPreco(plano.price)}/mês`
            };
        }
        return {
            destaque: formatarPreco(plano.price),
            detalhe: 'por mês'
        };
    }

    function renderizarTabela(container, planos) {
        const mensais = PLANOS_MENSAAIS
            .map(id => planos.find(p => p.id === id))
            .filter(Boolean);

        if (mensais.length < 2) return;

        const tabela = document.createElement('table');
        tabela.className = 'plan-compare__table';

        const legenda = document.createElement('caption');
        legenda.className = 'plan-compare__caption';
        legenda.textContent = 'Comparativo dos planos mensais';
        tabela.appendChild(legenda);

        const thead = document.createElement('thead');
        const linhaCabecalho = document.createElement('tr');
        const vazio = document.createElement('td');
        linhaCabecalho.appendChild(vazio);

        mensais.forEach(plano => {
            const th = document.createElement('th');
            th.scope = 'col';
            th.textContent = plano.name.replace('Teste Grátis (15 dias) + ', '');
            linhaCabecalho.appendChild(th);
        });

        thead.appendChild(linhaCabecalho);
        tabela.appendChild(thead);

        const tbody = document.createElement('tbody');

        const linhas = [
            {
                rotulo: 'Mensalidade',
                valor: plano => {
                    const preco = textoPrecoMensal(plano);
                    return `${preco.destaque} · ${preco.detalhe}`;
                }
            },
            {
                rotulo: 'Aulas iniciais',
                valor: plano => `${Number(plano.initialLessonsCount) || 21} aulas imediatas (Módulos 01 a 05)`
            },
            {
                rotulo: 'Módulos bônus',
                valor: plano => textoBonus(plano)
            },
            {
                rotulo: 'Adiantar 1 módulo bônus',
                valor: plano => {
                    const valor = Number(plano.advanceSingleModulePrice);
                    return Number.isFinite(valor) && valor > 0
                        ? `${formatarPreco(valor)} por módulo`
                        : 'Não se aplica — já incluso';
                }
            },
            {
                rotulo: 'E-book do método',
                valor: plano => (plano.id === 'mensal3' ? 'Incluído' : 'Não incluído')
            }
        ];

        linhas.forEach(linha => {
            const tr = document.createElement('tr');

            const th = document.createElement('th');
            th.scope = 'row';
            th.textContent = linha.rotulo;
            tr.appendChild(th);

            mensais.forEach(plano => {
                const td = document.createElement('td');
                td.textContent = linha.valor(plano);
                tr.appendChild(td);
            });

            tbody.appendChild(tr);
        });

        tabela.appendChild(tbody);

        const nota = document.createElement('p');
        nota.className = 'plan-compare__nota';
        nota.textContent = 'Valores oficiais confirmados no momento do pagamento pelo Mercado Pago. '
            + 'A mensalidade pode ser cancelada a qualquer momento.';

        container.replaceChildren(tabela, nota);
    }

    function renderizarEconomia(container, planos) {
        const base = planos.find(p => p.id === 'mensal1');
        if (!base) return;

        const precoMensalBase = Number(base.price);
        if (!Number.isFinite(precoMensalBase) || precoMensalBase <= 0) return;

        const periodos = PLANOS_PERIODO
            .map(id => planos.find(p => p.id === id))
            .filter(Boolean);

        if (periodos.length === 0) return;

        const linhas = periodos.map(plano => {
            const meses = Number(plano.months);
            const total = Number(plano.price);
            if (!Number.isFinite(meses) || !Number.isFinite(total) || meses <= 0) return null;

            const porMes = total / meses;
            const economia = precoMensalBase * meses - total;

            return {
                nome: plano.name.replace('Plano Básico ', '').replace(/[()]/g, '').trim(),
                id: plano.id,
                meses,
                total,
                porMes,
                economia
            };
        }).filter(Boolean);

        if (linhas.length === 0) return;

        const lista = document.createElement('ul');
        lista.className = 'plan-compare__economia-lista';

        linhas.forEach(item => {
            const li = document.createElement('li');
            const nome = document.createElement('strong');
            nome.textContent = item.nome;

            const meses = document.createElement('span');
            meses.textContent = `${item.meses} meses`;

            const total = document.createElement('span');
            total.textContent = `${formatarPreco(item.total)} à vista`;

            const mes = document.createElement('span');
            mes.textContent = `${formatarPreco(Number(item.porMes.toFixed(2)))}/mês`;

            li.append(nome, meses, total, mes);

            if (item.economia > 0.004) {
                const economia = document.createElement('span');
                economia.className = 'plan-compare__economia-valor';
                economia.textContent = `economize ${formatarPreco(Number(item.economia.toFixed(2)))}`;
                li.appendChild(economia);
            }

            lista.appendChild(li);
        });

        container.replaceChildren(lista);
    }

    async function iniciar() {
        const containerTabela = document.getElementById('plan-compare');
        const containerEconomia = document.getElementById('plan-economia');
        const api = globalThis.MenteSerenaApi || null;
        const url = '/api/v1/subscriptions/plans';

        if (!containerTabela && !containerEconomia) return;

        let lista = null;
        try {
            const resposta = api ? await api.get(url) : await fetch(url);
            const data = api ? resposta.data : (await resposta).json();
            const planos = Array.isArray(data?.plans) ? data.plans : data?.data?.plans;
            if (Array.isArray(planos) && planos.length > 0) lista = planos;
        } catch (_) {
            lista = null;
        }

        if (!lista) return;

        if (containerTabela) {
            renderizarTabela(containerTabela, lista);
            containerTabela.hidden = false;
        }
        if (containerEconomia) {
            renderizarEconomia(containerEconomia, lista);
            containerEconomia.hidden = false;
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', iniciar, { once: true });
    } else {
        iniciar();
    }
})();
