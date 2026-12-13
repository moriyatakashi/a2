const daily = document.getElementById("daily");

try {
  const response = await fetch("https://sawa-se-lane-qr4p4ojpcq-dt.a.run.app", {
    credentials: "omit",
    redirect: "error",
    cache: "no-store"
  });
  if (response.ok) {
    const { line } = await response.json();
    if (typeof line === "string") daily.textContent = line;
  }
} catch {
  // 通信できない日も入口をそのまま使える。
}
