(function () {
    'use strict';

    /**
     * Script compartilhado das páginas legais e informativas.
     * - Restaura o tema salvo (claro/escuro) sem "piscar".
     * - Controla o botão de tema com aria-pressed acessível.
     */

    const STORAGE_KEY = 'theme';
    const root = document.documentElement;

    function readTheme() {
        try {
            return window.localStorage.getItem(STORAGE_KEY);
        } catch {
            return null;
        }
    }

    function saveTheme(theme) {
        try {
            window.localStorage.setItem(STORAGE_KEY, theme);
        } catch {
            // Sem persistência: o tema ainda funciona nesta página.
        }
    }

    // Aplica o tema ANTES do DOMContentLoaded para evitar flash.
    const saved = readTheme();
    if (saved === 'dark' || saved === 'light') {
        root.setAttribute('data-bs-theme', saved);
    }

    function applyTheme(theme) {
        root.setAttribute('data-bs-theme', theme);
        const button = document.getElementById('theme-toggle');
        const icon = document.getElementById('theme-icon');
        if (!button) return;

        const isDark = theme === 'dark';
        button.setAttribute('aria-pressed', String(isDark));
        button.setAttribute('aria-label', isDark ? 'Ativar modo claro' : 'Ativar modo escuro');
        if (icon) {
            icon.textContent = isDark ? '☀' : '☾';
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        const current = root.getAttribute('data-bs-theme') === 'dark' ? 'dark' : 'light';
        applyTheme(current);

        const button = document.getElementById('theme-toggle');
        button?.addEventListener('click', () => {
            const next = root.getAttribute('data-bs-theme') === 'dark' ? 'light' : 'dark';
            applyTheme(next);
            saveTheme(next);
        });

        // Voltar ao topo (quando existir)
        document.querySelectorAll('[data-action="back-to-top"]').forEach(el => {
            el.addEventListener('click', (event) => {
                event.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
                document.getElementById('main-content')?.focus();
            });
        });
    });
})();
