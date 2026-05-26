document.addEventListener('DOMContentLoaded', () => {
    const videoUrlInput = document.getElementById('videoUrl');
    const downloadBtn = document.getElementById('downloadBtn');
    const resultSection = document.getElementById('resultSection');
    const loaderContainer = document.getElementById('loaderContainer');
    const videoCardContainer = document.getElementById('videoCardContainer');
    const errorContainer = document.getElementById('errorContainer');
    const toastMessageEl = document.getElementById('toastMessage');
    const liveToast = document.getElementById('liveToast');
    let toastInstance;

    if (liveToast) {
        toastInstance = new bootstrap.Toast(liveToast, { delay: 3000 });
    }

    function showToast(message, isError = false) {
        if (!toastMessageEl || !toastInstance) return;
        toastMessageEl.textContent = message;
        if (isError) {
            liveToast.querySelector('.toast-header').classList.add('text-danger');
        } else {
            liveToast.querySelector('.toast-header').classList.remove('text-danger');
        }
        toastInstance.show();
    }

    downloadBtn.addEventListener('click', () => {
        const url = videoUrlInput.value.trim();
        if (!url) {
            showToast('Вставь ссылку на YouTube видео', true);
            videoUrlInput.focus();
            return;
        }
        if (!url.includes('youtube.com/watch') && !url.includes('youtu.be/') && !url.includes('youtube.com/shorts/')) {
            showToast('Неверная ссылка на YouTube', true);
            return;
        }
        fetchVideoInfo(url);
    });

    videoUrlInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') downloadBtn.click();
    });

    async function fetchVideoInfo(url) {
        resultSection.style.display = 'block';
        loaderContainer.style.display = 'block';
        videoCardContainer.style.display = 'none';
        errorContainer.style.display = 'none';

        try {
            const response = await fetch('/api/info', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url })
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(errorData.error || 'Не удалось получить информацию');
            }

            const data = await response.json();
            displayVideoCard(data);
            showToast('Видео найдено! Выбери формат и качество');
        } catch (error) {
            displayError(error.message);
        }
    }

    function displayVideoCard(data) {
        loaderContainer.style.display = 'none';
        videoCardContainer.style.display = 'block';
        errorContainer.style.display = 'none';

        document.getElementById('videoTitle').textContent = data.title;
        document.getElementById('videoThumbnail').src = data.thumbnail;
        document.getElementById('videoDuration').textContent = data.duration;
        document.getElementById('videoAuthor').textContent = data.author;

        const mp4Container = document.getElementById('mp4Buttons');
        mp4Container.innerHTML = '';
        
        const qualities = ['2160p', '1440p', '1080p', '720p', '480p', '360p'];
        const availableQualities = data.formats.map(f => f.quality);
        const qualityToShow = qualities.filter(q => availableQualities.includes(q));
        
        if (qualityToShow.length > 0) {
            qualityToShow.forEach(quality => {
                const btn = document.createElement('button');
                btn.className = 'btn btn-outline-light btn-sm rounded-pill px-3 quality-btn';
                btn.innerHTML = `${quality}`;
                btn.addEventListener('click', () => downloadFile(data.id, 'mp4', quality.replace('p', '')));
                mp4Container.appendChild(btn);
            });
        } else {
            mp4Container.innerHTML = '<span class="text-muted">Нет доступных качеств</span>';
        }

        const mp3Container = document.getElementById('mp3Buttons');
        mp3Container.innerHTML = '';
        const mp3Btn = document.createElement('button');
        mp3Btn.className = 'btn btn-danger rounded-pill px-4';
        mp3Btn.innerHTML = '<i class="bi bi-music-note-beamed me-1"></i> Скачать MP3';
        mp3Btn.addEventListener('click', () => downloadFile(data.id, 'mp3', 'best'));
        mp3Container.appendChild(mp3Btn);

        document.getElementById('copyLinkBtn').onclick = () => {
            navigator.clipboard.writeText(`https://www.youtube.com/watch?v=${data.id}`).then(() => {
                showToast('Ссылка скопирована!');
            });
        };
    }

    function displayError(message) {
        loaderContainer.style.display = 'none';
        videoCardContainer.style.display = 'none';
        errorContainer.style.display = 'block';
        document.getElementById('errorMessage').textContent = message || 'Что-то пошло не так. Попробуй ещё раз.';
    }

    function downloadFile(videoId, type, quality) {
        showToast('Начинаю скачивание...');
        const downloadUrl = `/api/download?id=${videoId}&type=${type}&quality=${quality}`;
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = '';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => {
            showToast('Скачивание началось! Проверь папку загрузок.');
        }, 1500);
    }

    window.resetApp = function() {
        resultSection.style.display = 'none';
        videoUrlInput.value = '';
        videoUrlInput.focus();
    };
});