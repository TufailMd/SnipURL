import http from "k6/http";
import { check } from "k6";

export const options = {
  vus: 5,
  duration: "30s",
};

const BASE_URL = __ENV.BASE_URL;
const SHORT_ID = "UYkOBKq";

export default function () {
  const response = http.get(`${BASE_URL}/${SHORT_ID}`, {
    redirects: 0,
    tags: { endpoint: "production-redirect" },
  });

  check(response, {
    "status is 302": (r) => r.status === 302,
  });
}
