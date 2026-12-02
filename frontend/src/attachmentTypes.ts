const textExtensions = /^(html?|txt|md|csv|tsv|log|json|ya?ml|xml|svg|css|js|jsx|ts|tsx|py|sh|sql|ini|toml|java|cpp|c|h|rs|go)$/;

export function isTextAttachment(name: string) {
  return textExtensions.test(name.split('.').pop()?.toLowerCase() || '');
}
