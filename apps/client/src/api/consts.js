export const BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
export const BASE_API_URL = `${BASE_URL}/api`;
export const OSRM_URL =
  import.meta.env.VITE_OSRM_URL || "http://localhost:5001/route/v1";

// In production Nginx routes /route/v1/foot/ to the foot OSRM instance under
// the same origin; in dev without Nginx, foot runs directly on port 5002
// (even when VITE_OSRM_URL is explicitly set to localhost:5001).
export const resolveOsrmFootUrl = (footEnv, carEnv) => {
  if (footEnv) return footEnv;
  if (!carEnv) return "http://localhost:5002/route/v1";
  return carEnv.replace(
    /^(https?:\/\/(?:localhost|127\.0\.0\.1)):5001(\/|$)/,
    "$1:5002$2",
  );
};

export const OSRM_FOOT_URL = resolveOsrmFootUrl(
  import.meta.env.VITE_OSRM_FOOT_URL,
  import.meta.env.VITE_OSRM_URL,
);
export const RELEASE_VERSION =
  import.meta.env.VITE_RELEASE_VERSION || "Dev Build";
