const csvValue = (value) =>
  `"${String(value ?? "").replaceAll('"', '""')}"`;

export function downloadLinksCsv(links) {
  const headers = [
    "Short URL",
    "Original destination",
    "Clicks",
  ];

  const rows = links.map((link) => [
    link.short_url,
    link.full_url,
    link.clicks || 0,
  ]);

  const blob = new Blob(
    [
      [headers, ...rows]
        .map((row) => row.map(csvValue).join(","))
        .join("\n"),
    ],
    { type: "text/csv;charset=utf-8" }
  );

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = "snipurl-links.csv";
  anchor.click();

  URL.revokeObjectURL(url);
}
