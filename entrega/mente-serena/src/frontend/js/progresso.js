window.updateProgressUI = function (currentLessonNumber, totalLessons) {
    const progressText = document.getElementById('progress-text');
    const progressBar = document.getElementById('course-progress');
    const progressContainer = document.getElementById('course-progress-bar');

    if (progressText && progressBar) {
        progressText.textContent = `${currentLessonNumber}/${totalLessons}`;

        const percentage = Math.round((currentLessonNumber / totalLessons) * 100);
        progressBar.style.width = `${percentage}%`;

        if (progressContainer) {
            progressContainer.setAttribute('aria-valuenow', String(percentage));
        }
    }
};
