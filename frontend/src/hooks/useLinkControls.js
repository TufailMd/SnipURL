import { useMemo, useState } from "react";

export function useLinkControls(urls) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("default");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [selected, setSelected] = useState(new Set());

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();

    const matches = query
      ? urls.filter((link) =>
          `${link.short_url} ${link.full_url}`
            .toLowerCase()
            .includes(query)
        )
      : urls;

    return sort === "clicks"
      ? [...matches].sort(
          (a, b) => (b.clicks || 0) - (a.clicks || 0)
        )
      : matches;
  }, [urls, search, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / size));
  const safePage = Math.min(page, pageCount);

  const visible = filtered.slice(
    (safePage - 1) * size,
    safePage * size
  );

  const changeSearch = (value) => {
    setSearch(value);
    setPage(1);
  };

  const changeSort = (value) => {
    setSort(value);
    setPage(1);
  };

  const toggle = (id) =>
    setSelected((current) => {
      const next = new Set(current);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const toggleAll = (items) =>
    setSelected((current) => {
      const next = new Set(current);

      const selectAll = !items.every((item) =>
        next.has(item._id)
      );

      items.forEach((item) =>
        selectAll ? next.add(item._id) : next.delete(item._id)
      );

      return next;
    });

  return {
    search,
    setSearch: changeSearch,
    sort,
    setSort: changeSort,
    page: safePage,
    setPage,
    size,
    setSize,
    selected,
    setSelected,
    filtered,
    visible,
    toggle,
    toggleAll,
  };
}
