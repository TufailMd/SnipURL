import http from "k6/http";
import { check } from "k6";

export const options = {
  vus: 100,
  duration: "30s",
};

const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";

export default function () {
  // Reuse 100 seeded URLs to exercise Redis cache hits
  const id = (__VU + __ITER) % 100;
  const url = `${BASE_URL}/loadtest-${id}`;

  const response = http.get(url, {
    redirects: 0,
    tags: { endpoint: "redirect-cache" },
  });

  check(response, {
    "status is 302": (r) => r.status === 302,
  });
}
