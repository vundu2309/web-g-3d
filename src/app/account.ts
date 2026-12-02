import { hubArtUrl } from "../ui/hub-canvas";
import {
  accountError,
  currentPlayer,
  loginPlayer,
  registerPlayer,
  resendConfirmation,
  resetPassword,
} from "../platform/account";
import type { PlayerAccount as User } from "../platform/account";

const ICON_CLOSE =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const ICON_EYE =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
const ICON_EYE_OFF =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 3l18 18"/><path d="M10.6 10.6a2.5 2.5 0 0 0 3.5 3.5"/><path d="M9.9 5.2A10.4 10.4 0 0 1 12 5c6.2 0 10 7 10 7a16.8 16.8 0 0 1-3.3 4.2"/><path d="M6.3 6.3A16.5 16.5 0 0 0 2 12s3.8 7 10 7a9.7 9.7 0 0 0 4.2-.9"/></svg>';

async function openAccount(signal?: AbortSignal): Promise<User | null> {
  const user = await currentPlayer();
  if (user) return user;
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "account-dialog account-screen";
    dialog.style.backgroundImage = hubArtUrl();
    dialog.setAttribute("aria-labelledby", "account-title");
    dialog.setAttribute("aria-describedby", "account-intro");
    let mode: "login" | "register" | "reset" | "confirm" = "login";
    // Kept only in memory while the player confirms their email; never stored.
    let waiting: { email: string; password: string } | undefined;
    let pending = false;
    const controller = new AbortController();
    function close(user: User | null) {
      controller.abort();
      dialog.close();
      dialog.remove();
      resolve(user);
    }
    function renderConfirm() {
      dialog.innerHTML = `<div class="account-card"><div class="account-heading"><h1 id="account-title">Kiểm tra email của bạn</h1><button type="button" class="account-close" data-auth="close" aria-label="Đóng">${ICON_CLOSE}</button></div><p id="account-intro" class="account-intro" data-confirm-text></p><ol class="confirm-steps"><li>Mở email vừa gửi (xem cả mục Spam).</li><li>Bấm liên kết xác nhận trong email.</li><li>Quay lại đây và bấm nút bên dưới.</li></ol><p class="form-error" role="alert" hidden></p><p class="auth-status" role="status"></p><button class="button primary" type="button" data-auth="confirmed">Tôi đã xác nhận, đăng nhập</button><div class="account-links"><button class="account-link" type="button" data-auth="resend">Gửi lại email</button><button class="account-link" type="button" data-auth="back">Đổi email</button></div></div>`;
      // The address is user input: set it as text, never as markup.
      dialog.querySelector("[data-confirm-text]")!.textContent =
        `Đã tạo tài khoản. Chúng tôi vừa gửi liên kết xác nhận tới ${waiting?.email ?? "email của bạn"}.`;
      dialog.querySelector<HTMLElement>('[data-auth="confirmed"]')?.focus();
    }
    /** Runs one button action with the same busy/error handling as the form. */
    function perform(task: () => Promise<void>) {
      if (pending) return;
      const error = dialog.querySelector<HTMLElement>("[role=alert]")!;
      const status = dialog.querySelector<HTMLElement>(".auth-status")!;
      error.hidden = true;
      status.textContent = "Đang xử lý…";
      pending = true;
      const controls = dialog.querySelectorAll<
        HTMLInputElement | HTMLButtonElement
      >("input,button");
      controls.forEach((el) => (el.disabled = true));
      void task()
        .catch((e: unknown) => {
          error.textContent = accountError(e);
          error.hidden = false;
          status.textContent = "";
        })
        .finally(() => {
          pending = false;
          if (dialog.isConnected)
            controls.forEach((el) => (el.disabled = false));
        });
    }
    function render() {
      if (mode === "confirm") return renderConfirm();
      const title =
        mode === "login"
          ? "Đăng nhập"
          : mode === "register"
            ? "Tạo tài khoản"
            : "Quên mật khẩu";
      const tabs =
        mode === "reset"
          ? ""
          : `<div class="account-tabs" role="group" aria-label="Chế độ tài khoản"><button type="button" class="account-tab" data-auth="mode-login" aria-pressed="${mode === "login"}">Đăng nhập</button><button type="button" class="account-tab" data-auth="mode-register" aria-pressed="${mode === "register"}">Đăng ký</button></div>`;
      const identityFields =
        mode === "register"
          ? `<div class="form-row-2"><div class="form-field"><label for="account-name">Tên người chơi</label><input id="account-name" name="displayName" maxlength="24" autocomplete="nickname" placeholder="Thuyền trưởng…" required /></div><div class="form-field"><label for="account-email">Email</label><input id="account-email" name="email" type="email" autocomplete="email" placeholder="ten@email.com" required /></div></div>`
          : `<div class="form-field"><label for="account-email">Email</label><input id="account-email" name="email" type="email" autocomplete="email" placeholder="ten@email.com" required /></div>`;
      const passwordBlock =
        mode !== "reset"
          ? `<div class="form-field"><div class="field-label-row"><label for="account-password">Mật khẩu</label>${mode === "login" ? '<button class="account-link is-inline" type="button" data-auth="reset">Quên mật khẩu?</button>' : ""}</div><div class="password-field"><input id="account-password" name="password" type="password" autocomplete="${mode === "register" ? "new-password" : "current-password"}" placeholder="••••••••" ${mode === "register" ? 'minlength="6"' : ""} required /><button class="password-toggle" type="button" data-auth="show" aria-pressed="false" aria-label="Hiện mật khẩu">${ICON_EYE}</button></div>${mode === "register" ? '<p class="field-hint">Ít nhất 6 ký tự. Không dùng lại mật khẩu của dịch vụ khác.</p>' : ""}</div>`
          : '<p class="field-hint">Nhập email để nhận hướng dẫn đặt lại mật khẩu.</p>';
      const footerSwitch =
        mode === "login"
          ? '<button class="account-link" type="button" data-auth="switch">Chưa có tài khoản? <strong>Đăng ký</strong></button>'
          : mode === "register"
            ? '<button class="account-link" type="button" data-auth="switch">Đã có tài khoản? <strong>Đăng nhập</strong></button>'
            : '<button class="account-link" type="button" data-auth="mode-login">Quay lại <strong>Đăng nhập</strong></button>';
      dialog.innerHTML = `<div class="account-card is-${mode}"><div class="account-heading"><div class="account-title-group"><h1 id="account-title">${title}</h1><p id="account-intro" class="account-intro">Tài khoản của bạn, cùng chơi ở mọi thiết bị.</p></div>${tabs}<button type="button" class="account-close" data-auth="close" aria-label="Đóng">${ICON_CLOSE}</button></div><form id="account-form">${identityFields}${passwordBlock}<p class="form-error" role="alert" hidden></p><p class="auth-status" role="status"></p><button class="button primary" type="submit">${mode === "reset" ? "Gửi hướng dẫn" : title}</button></form><div class="account-links">${footerSwitch}</div></div>`;
      dialog.querySelector<HTMLInputElement>("input")?.focus();
    }
    dialog.addEventListener(
      "cancel",
      (event) => {
        event.preventDefault();
        if (!pending) close(null);
      },
      { signal: controller.signal },
    );
    dialog.addEventListener(
      "click",
      (event) => {
        if (pending) return;
        const action = (event.target as HTMLElement).closest<HTMLElement>(
          "[data-auth]",
        )?.dataset.auth;
        if (action === "close") close(null);
        if (action === "switch") {
          mode = mode === "login" ? "register" : "login";
          render();
        }
        if (action === "mode-login" && mode !== "login") {
          mode = "login";
          render();
        }
        if (action === "mode-register" && mode !== "register") {
          mode = "register";
          render();
        }
        if (action === "reset") {
          mode = "reset";
          render();
        }
        if (action === "back") {
          mode = "register";
          render();
        }
        if (action === "confirmed" && waiting) {
          const { email, password } = waiting;
          perform(async () => {
            // Signing in is the proof of confirmation: it only works once the link was used.
            close(await loginPlayer(email, password));
          });
        }
        if (action === "resend" && waiting) {
          const { email } = waiting;
          perform(async () => {
            await resendConfirmation(email);
            dialog.querySelector(".auth-status")!.textContent =
              "Đã gửi lại email. Hãy kiểm tra hộp thư và mục Spam.";
          });
        }
        if (action === "show") {
          const input =
            dialog.querySelector<HTMLInputElement>("#account-password")!;
          const show = input.type === "password";
          input.type = show ? "text" : "password";
          const button =
            dialog.querySelector<HTMLButtonElement>('[data-auth="show"]')!;
          button.innerHTML = show ? ICON_EYE_OFF : ICON_EYE;
          button.setAttribute("aria-pressed", String(show));
          button.setAttribute(
            "aria-label",
            show ? "Ẩn mật khẩu" : "Hiện mật khẩu",
          );
        }
      },
      { signal: controller.signal },
    );
    dialog.addEventListener(
      "submit",
      (event) => {
        event.preventDefault();
        if (pending) return;
        const form = dialog.querySelector<HTMLFormElement>("form")!;
        const data = new FormData(form);
        const email = String(data.get("email") || "");
        const password = String(data.get("password") || "");
        const error = dialog.querySelector<HTMLElement>("[role=alert]")!;
        const status = dialog.querySelector<HTMLElement>(".auth-status")!;
        error.hidden = true;
        status.textContent = "Đang xử lý…";
        pending = true;
        dialog
          .querySelectorAll<
            HTMLInputElement | HTMLButtonElement
          >("input,button")
          .forEach((el) => {
            el.disabled = true;
          });
        void (async () => {
          try {
            if (mode === "reset") {
              await resetPassword(email);
              status.textContent =
                "Nếu email có tài khoản, bạn sẽ nhận được hướng dẫn đặt lại mật khẩu.";
            } else {
              const signedIn =
                mode === "login"
                  ? await loginPlayer(email, password)
                  : await registerPlayer(
                      email,
                      password,
                      String(data.get("displayName") || ""),
                    );
              if (signedIn) close(signedIn);
              else {
                // Email confirmation is on: say so clearly instead of clearing the form.
                waiting = { email, password };
                mode = "confirm";
                render();
              }
            }
          } catch (e) {
            error.textContent = accountError(e);
            error.hidden = false;
            status.textContent = "";
          } finally {
            pending = false;
            if (dialog.isConnected)
              dialog
                .querySelectorAll<
                  HTMLInputElement | HTMLButtonElement
                >("input,button")
                .forEach((el) => {
                  el.disabled = false;
                });
          }
        })();
      },
      { signal: controller.signal },
    );
    signal?.addEventListener("abort", () => close(null), {
      once: true,
      signal: controller.signal,
    });
    if (signal?.aborted) {
      close(null);
      return;
    }
    document.body.append(dialog);
    render();
    dialog.showModal();
  });
}

let active: Promise<User | null> | undefined;
export function requirePlayer(signal?: AbortSignal): Promise<User | null> {
  if (!active)
    active = openAccount(signal).finally(() => {
      active = undefined;
    });
  return active;
}
