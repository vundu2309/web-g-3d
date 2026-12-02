import { accountError, updatePassword } from "../platform/account";

const ICON_CLOSE =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const ICON_EYE =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
const ICON_EYE_OFF =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 3l18 18"/><path d="M10.6 10.6a2.5 2.5 0 0 0 3.5 3.5"/><path d="M9.9 5.2A10.4 10.4 0 0 1 12 5c6.2 0 10 7 10 7a16.8 16.8 0 0 1-3.3 4.2"/><path d="M6.3 6.3A16.5 16.5 0 0 0 2 12s3.8 7 10 7a9.7 9.7 0 0 0 4.2-.9"/></svg>';

let active: HTMLDialogElement | undefined;
export function openPasswordRecovery(signal: AbortSignal) {
  if (signal.aborted || active?.isConnected) return;
  const dialog = document.createElement("dialog");
  active = dialog;
  dialog.className = "account-dialog";
  dialog.setAttribute("aria-labelledby", "recovery-title");
  dialog.innerHTML = `<div class="account-card"><div class="account-heading"><div class="account-title-group"><h1 id="recovery-title">Đặt mật khẩu mới</h1></div><button type="button" class="account-close" data-close aria-label="Đóng">${ICON_CLOSE}</button></div><form id="recovery-form"><div class="form-field"><label for="recovery-password">Mật khẩu mới</label><div class="password-field"><input id="recovery-password" name="password" type="password" minlength="6" autocomplete="new-password" placeholder="••••••••" required /><button class="password-toggle" type="button" data-toggle="recovery-password" aria-pressed="false" aria-label="Hiện mật khẩu">${ICON_EYE}</button></div></div><div class="form-field"><label for="recovery-confirm">Nhập lại mật khẩu mới</label><div class="password-field"><input id="recovery-confirm" name="confirm" type="password" minlength="6" autocomplete="new-password" placeholder="••••••••" required /><button class="password-toggle" type="button" data-toggle="recovery-confirm" aria-pressed="false" aria-label="Hiện mật khẩu">${ICON_EYE}</button></div></div><p class="form-error" role="alert" hidden></p><p class="auth-status" role="status"></p><button class="button primary" type="submit">Lưu mật khẩu</button></form></div>`;
  const controller = new AbortController();
  let pending = false;
  function close() {
    controller.abort();
    dialog.close();
    dialog.remove();
    if (active === dialog) active = undefined;
  }
  const password =
    dialog.querySelector<HTMLInputElement>("#recovery-password")!;
  const confirm = dialog.querySelector<HTMLInputElement>("#recovery-confirm")!;
  dialog.addEventListener(
    "click",
    (event) => {
      if (pending) return;
      const target = event.target as HTMLElement;
      if (target.closest("[data-close]")) {
        close();
        return;
      }
      const toggle = target.closest<HTMLButtonElement>("[data-toggle]");
      if (toggle?.dataset.toggle) {
        const input = dialog.querySelector<HTMLInputElement>(
          `#${toggle.dataset.toggle}`,
        );
        if (!input) return;
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        toggle.innerHTML = show ? ICON_EYE_OFF : ICON_EYE;
        toggle.setAttribute("aria-pressed", String(show));
        toggle.setAttribute(
          "aria-label",
          show ? "Ẩn mật khẩu" : "Hiện mật khẩu",
        );
      }
    },
    { signal: controller.signal },
  );
  dialog.addEventListener(
    "cancel",
    (event) => {
      event.preventDefault();
      if (!pending) close();
    },
    { signal: controller.signal },
  );
  dialog.addEventListener(
    "submit",
    (event) => {
      event.preventDefault();
      if (pending) return;
      const error = dialog.querySelector<HTMLElement>("[role=alert]")!;
      const status = dialog.querySelector<HTMLElement>("[role=status]")!;
      error.hidden = true;
      if (password.value !== confirm.value) {
        error.textContent = "Hai mật khẩu chưa trùng nhau.";
        error.hidden = false;
        return;
      }
      pending = true;
      const controls = dialog.querySelectorAll<
        HTMLInputElement | HTMLButtonElement
      >("input,button");
      controls.forEach((control) => {
        control.disabled = true;
      });
      void updatePassword(password.value)
        .then(() => {
          password.value = "";
          confirm.value = "";
          dialog.querySelector("form")!.remove();
          const result = document.createElement("p");
          result.className = "auth-status";
          result.setAttribute("role", "status");
          result.textContent = "Đã đổi mật khẩu. Bạn có thể tiếp tục chơi.";
          dialog.querySelector(".account-card")!.append(result);
        })
        .catch((reason) => {
          if (dialog.isConnected) {
            error.textContent = accountError(reason);
            error.hidden = false;
            status.textContent = "";
          }
        })
        .finally(() => {
          pending = false;
          if (dialog.isConnected)
            controls.forEach((control) => {
              control.disabled = false;
            });
        });
    },
    { signal: controller.signal },
  );
  signal.addEventListener("abort", close, {
    once: true,
    signal: controller.signal,
  });
  document.body.append(dialog);
  dialog.showModal();
  password.focus();
}
