// Follow server pagination even when the server caps the requested page size.
export async function readAllPages(request) {
  const items = [];
  let page = 0;
  let totalPages = 1;
  do {
    const response = await request(page);
    if (!response.ok) throw new Error(`Ошибка HTTP: ${response.status}`);
    const data = await response.json();
    const content = Array.isArray(data) ? data : data.content;
    if (!Array.isArray(content)) throw new Error('Некорректный ответ сервера');
    items.push(...content);
    totalPages = data.page?.totalPages ?? data.totalPages ?? 1;
    page += 1;
  } while (page < totalPages);
  return items;
}
