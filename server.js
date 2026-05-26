import express from 'express';
import cors from 'cors';
import { exec } from 'child_process';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const downloadsDir = path.join(__dirname, 'downloads');
if (!fs.existsSync(downloadsDir)) {
    fs.mkdirSync(downloadsDir);
}

async function checkYtDlp() {
    try {
        await execCommand('yt-dlp --version');
        console.log('✓ yt-dlp найден');
        return true;
    } catch (error) {
        console.error('✗ yt-dlp не найден. Установите его: https://github.com/yt-dlp/yt-dlp');
        return false;
    }
}

setInterval(() => {
    fs.readdir(downloadsDir, (err, files) => {
        if (err) return;
        files.forEach(file => {
            const filePath = path.join(downloadsDir, file);
            fs.stat(filePath, (err, stats) => {
                if (err) return;
                if (Date.now() - stats.mtimeMs > 10 * 60 * 1000) {
                    fs.unlink(filePath, () => {});
                }
            });
        });
    });
}, 5 * 60 * 1000);

const execCommand = (command) => {
    return new Promise((resolve, reject) => {
        exec(command, { maxBuffer: 1024 * 1024 * 10 }, (error, stdout, stderr) => {
            if (error) {
                return reject(error);
            }
            resolve(stdout.trim());
        });
    });
};

app.post('/api/info', async (req, res) => {
    const { url } = req.body;
    if (!url) {
        return res.status(400).json({ error: 'URL обязателен' });
    }

    const urlPattern = /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
    if (!urlPattern.test(url)) {
        return res.status(400).json({ error: 'Неверная ссылка YouTube' });
    }

    try {
        const ytDlpPath = 'yt-dlp';
        const command = `"${ytDlpPath}" --dump-json --no-playlist "${url}"`;
        const output = await execCommand(command);
        const videoInfo = JSON.parse(output);

        if (!videoInfo || !videoInfo.id) {
            throw new Error('Не удалось получить информацию о видео');
        }

        const response = {
            id: videoInfo.id,
            title: videoInfo.title || 'Без названия',
            thumbnail: videoInfo.thumbnail || '',
            duration: formatDuration(videoInfo.duration),
            author: videoInfo.uploader || videoInfo.channel || 'Неизвестный автор',
            formats: videoInfo.formats
                .filter(f => f.vcodec !== 'none' && f.width && f.height)
                .map(f => ({
                    quality: f.height + 'p',
                    type: 'mp4',
                    formatId: f.format_id,
                    filesize: f.filesize || 0
                }))
                .filter((f, i, arr) => arr.findIndex(t => t.quality === f.quality) === i)
                .sort((a, b) => parseInt(b.quality) - parseInt(a.quality))
        };

        res.json(response);
    } catch (error) {
        console.error('Ошибка получения информации:', error);
        res.status(500).json({ error: 'Не удалось получить информацию о видео' });
    }
});

app.get('/api/download', async (req, res) => {
    const { id, type = 'mp4', quality = '720' } = req.query;

    if (!id) {
        return res.status(400).json({ error: 'ID видео обязателен' });
    }

    const videoUrl = `https://www.youtube.com/watch?v=${id}`;

    try {
        const ytDlpPath = 'yt-dlp';
        let finalFilename = '';

        if (type === 'mp3') {
            const outputFile = path.join(downloadsDir, `${id}_audio.mp3`);
            const command = `"${ytDlpPath}" -f bestaudio --extract-audio --audio-format mp3 --audio-quality 0 -o "${outputFile}" "${videoUrl}" --no-playlist --no-warnings --no-check-certificates`;
            await execCommand(command);
            finalFilename = `${id}_audio.mp3`;
        } else {
            const outputFile = path.join(downloadsDir, `${id}_${quality}.mp4`);
            const command = `"${ytDlpPath}" -f "bestvideo[height<=${quality}][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=${quality}]+bestaudio/best[height<=${quality}]" --merge-output-format mp4 --recode-video mp4 -o "${outputFile}" "${videoUrl}" --no-playlist --no-warnings`;
            await execCommand(command);
            finalFilename = `${id}_${quality}.mp4`;
        }

        const filePath = path.join(downloadsDir, finalFilename);

        if (!fs.existsSync(filePath)) {
            return res.status(500).json({ error: 'Файл не был создан' });
        }

        const cleanTitle = `video.${type === 'mp3' ? 'mp3' : 'mp4'}`;

        res.setHeader('Content-Disposition', `attachment; filename="${cleanTitle}"`);
        res.setHeader('Content-Type', type === 'mp3' ? 'audio/mpeg' : 'video/mp4');

        const fileStream = fs.createReadStream(filePath);
        fileStream.pipe(res);

        fileStream.on('close', () => {
            setTimeout(() => {
                try {
                    if (fs.existsSync(filePath)) {
                        fs.unlinkSync(filePath);
                    }
                } catch (e) {
                    console.error('Ошибка удаления файла:', e);
                }
            }, 2000);
        });

        fileStream.on('error', (err) => {
            console.error('Ошибка чтения файла:', err);
            if (!res.headersSent) {
                res.status(500).json({ error: 'Ошибка при отправке файла' });
            }
        });

    } catch (error) {
        console.error('Ошибка скачивания:', error);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Не удалось скачать файл' });
        }
    }
});

function formatDuration(seconds) {
    if (!seconds) return '00:00';
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    if (hrs > 0) return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

app.listen(PORT, async () => {
    console.log(`SnapSave запущен на http://localhost:${PORT}`);
    await checkYtDlp();
});