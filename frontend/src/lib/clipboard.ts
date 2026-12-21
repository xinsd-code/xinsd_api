/**
 * 复制文本到剪贴板;失败时抛错,由调用方的既有失败分支提示。
 * Clipboard API 仅在安全上下文(HTTPS / localhost)暴露,公网 HTTP 部署下
 * navigator.clipboard 为 undefined,此处降级为隐藏 textarea + execCommand。
 */
export async function copyTextToClipboard(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // 权限拒绝等,走降级路径
    }
  }
  if (typeof document === 'undefined') throw new Error('剪贴板不可用');
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  textarea.setSelectionRange(0, text.length);
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    document.body.removeChild(textarea);
  }
  if (!copied) throw new Error('剪贴板不可用,请手动复制');
}
