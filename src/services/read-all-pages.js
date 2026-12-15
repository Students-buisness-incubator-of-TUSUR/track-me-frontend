// Follow server pagination even when the server caps the requested page size.
export async function readAllPages(request) {
  const items = [];
  async function readPage(page) {
    const response = await request(page);
    if (!response.ok) throw new Error(`Ошибка HTTP: ${response.status}`);
    const data = await response.json();
    // The workspace adapter has already read and verified every server page.
    if (Array.isArray(response.allContent)) return response.allContent;
    const content = Array.isArray(data) ? data : data.content;
    if (!Array.isArray(content)) throw new Error('Некорректный ответ сервера');
    items.push(...content);
    const totalPages = data.page?.totalPages ?? data.totalPages ?? 1;
    if (page + 1 < totalPages) return readPage(page + 1);
    return items;
  }
  return readPage(0);
}
