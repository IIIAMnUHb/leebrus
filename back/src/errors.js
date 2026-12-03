"use strict";

class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const E = {
  validation: (fields) => new ApiError(400, "VALIDATION_ERROR", "Invalid request parameters", { fields }),
  unauthorized: () => new ApiError(401, "UNAUTHORIZED", "Missing, invalid or expired session token"),
  invalidCredentials: () => new ApiError(401, "INVALID_CREDENTIALS", "Librus rejected the login or password"),
  reauthFailed: () =>
    new ApiError(401, "LIBRUS_REAUTH_FAILED", "Stored Librus credentials are no longer valid, please log in again"),
  notFound: (what = "Resource") => new ApiError(404, "NOT_FOUND", `${what} not found`),
  librusUnavailable: () => new ApiError(502, "LIBRUS_UNAVAILABLE", "Librus is unavailable right now"),
  busesUnavailable: () => new ApiError(502, "BUSES_UNAVAILABLE", "Bus departures service is unavailable right now"),
};

/** Thrown by the Librus client when Synergia answers with the "no access" page. */
class LibrusSessionExpired extends Error {
  constructor() {
    super("Librus session expired");
    this.name = "LibrusSessionExpired";
  }
}

module.exports = { ApiError, E, LibrusSessionExpired };
