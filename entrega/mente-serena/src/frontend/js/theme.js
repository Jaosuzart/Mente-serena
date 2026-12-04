document.addEventListener('DOMContentLoaded', () => {
    const htmlElement = document.documentElement;
    const themeToggleBtn = document.getElementById('theme-toggle');
    const themeIcon = document.getElementById('theme-icon');

    const savedTheme = localStorage.getItem('theme');
    
    const initialTheme = savedTheme ? savedTheme : 'light';
    setTheme(initialTheme);

    if (themeToggleBtn) {
        themeToggleBtn.addEventListener('click', () => {
            const currentTheme = htmlElement.getAttribute('data-bs-theme');
            const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
            
            setTheme(newTheme);
            localStorage.setItem('theme', newTheme);
        });
    }

    function setTheme(themeName) {
        htmlElement.setAttribute('data-bs-theme', themeName);

        const isDark = themeName === 'dark';

        if (themeToggleBtn) {
            // Mantém o estado acessível coerente com o título do botão.
            themeToggleBtn.setAttribute('aria-pressed', String(isDark));
            themeToggleBtn.setAttribute('aria-label', isDark ? 'Mudar para modo claro' : 'Mudar para modo escuro');
        }

        if (themeIcon) {
            themeIcon.className = isDark ? 'bi bi-sun-fill' : 'bi bi-moon-fill';
        }

        if (themeToggleBtn) {
            themeToggleBtn.className = isDark ? 'btn btn-outline-light rounded-circle' : 'btn btn-outline-dark rounded-circle';
        }
    }
});
