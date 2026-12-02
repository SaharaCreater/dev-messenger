import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';

type Preview = {
  name: string;
  url: string;
  kind: 'html' | 'text' | 'image' | 'pdf' | 'unsupported';
  text?: string;
};

const imageTypes: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  avif: 'image/avif',
};

const textExtensions = /^(txt|md|csv|tsv|log|json|ya?ml|xml|svg|css|js|jsx|ts|tsx|py|sh|sql|ini|toml|java|cpp|c|h|rs|go)$/;

function attachmentName(response: Response) {
  const disposition = response.headers.get('Content-Disposition') || '';
  const encoded = /filename\*=utf-8''([^;]+)/i.exec(disposition)?.[1];
  return encoded ? decodeURIComponent(encoded) : /filename="([^"]+)"/i.exec(disposition)?.[1] || 'Вложение';
}

const documentPolicy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">`;

function isolatedHtml(html: string) {
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
  return doctype
    ? doctype[0] + documentPolicy + html.slice(doctype[0].length)
    : '<!doctype html>' + documentPolicy + html;
}

function needsScripts(html: string) {
  return /<script\b/i.test(html) &&
    /<(?:div|main)\b[^>]*\bid\s*=\s*["'](?:app|root|__next)["'][^>]*>\s*<\//i.test(html);
}

export function AttachmentPage({ channelId, messageId }: { channelId: string; messageId: string }) {
  const [preview, setPreview] = useState<Preview>();
  const [showSource, setShowSource] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let url = '';
    async function load() {
      const response = await apiRequest(`/api/channels/${channelId}/messages/${messageId}/attachment`, {
        signal: controller.signal,
      });
      const name = attachmentName(response);
      const extension = name.split('.').pop()?.toLowerCase() || '';
      const imageType = imageTypes[extension];
      let kind: Preview['kind'] = 'unsupported';
      if (extension === 'html' || extension === 'htm') kind = 'html';
      else if (textExtensions.test(extension)) kind = 'text';
      else if (imageType) kind = 'image';
      else if (extension === 'pdf') kind = 'pdf';

      const blob = await response.blob();
      const text = kind === 'html' || kind === 'text' ? await blob.text() : undefined;
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(kind === 'image' || kind === 'pdf'
        ? blob.slice(0, blob.size, imageType || 'application/pdf')
        : blob);
      setPreview({ name, url, kind, text });
      setShowSource(kind === 'html' && needsScripts(text || ''));
    }
    load().catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [channelId, messageId]);

  return (
    <main className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <header className="flex items-center justify-between gap-4 border-b border-zinc-800 px-5 py-3">
        <h1 className="truncate font-medium">{preview?.name || 'Вложение'}</h1>
        {preview && <a className="rounded bg-indigo-600 px-3 py-1.5 text-sm" href={preview.url} download={preview.name}>Скачать</a>}
      </header>
      {error && <p role="alert" className="p-5 text-rose-400">Файл недоступен. Проверьте, что вы вошли в аккаунт и у вас есть доступ к чату.</p>}
      {!preview && !error && <p className="p-5 text-zinc-400">Загрузка файла…</p>}
      {preview?.kind === 'html' && (
        <>
          <div className="space-y-2 border-b border-zinc-800 px-5 py-3">
            <div className="flex gap-2 text-sm">
              <button type="button" aria-pressed={!showSource} onClick={() => setShowSource(false)}
                className="rounded px-3 py-1.5 aria-pressed:bg-zinc-800">Превью</button>
              <button type="button" aria-pressed={showSource} onClick={() => setShowSource(true)}
                className="rounded px-3 py-1.5 aria-pressed:bg-zinc-800">Исходный код</button>
            </div>
          </div>
          {showSource ? (
            <pre className="overflow-auto whitespace-pre-wrap break-words p-5 text-sm">{preview.text}</pre>
          ) : (
            <iframe sandbox="" title={preview.name} className="min-h-[82vh] w-full bg-white"
              srcDoc={isolatedHtml(preview.text || '')} />
          )}
        </>
      )}
      {preview?.kind === 'text' && <pre className="overflow-auto whitespace-pre-wrap break-words p-5 text-sm">{preview.text}</pre>}
      {preview?.kind === 'image' && <img className="mx-auto max-h-[88vh] max-w-full object-contain p-4" src={preview.url} alt={preview.name} />}
      {preview?.kind === 'pdf' && <iframe title={preview.name} className="min-h-[90vh] w-full" src={preview.url} />}
      {preview?.kind === 'unsupported' && <p className="p-5 text-zinc-400">Для этого формата доступно скачивание.</p>}
    </main>
  );
}
