(function () {
  const notice = document.getElementById("clipboard-notice");
  let noticeTimer;

  function showBlockedNotice() {
    notice.classList.add("visible");
    window.clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => notice.classList.remove("visible"), 1800);
  }

  document.addEventListener("copy", event => {
    event.preventDefault();
    showBlockedNotice();
  }, true);

  document.addEventListener("paste", event => {
    if (event.target instanceof Element && event.target.closest("[data-no-paste]")) {
      event.preventDefault();
      showBlockedNotice();
    }
  });

  document.addEventListener("drop", event => {
    if (event.target instanceof Element && event.target.closest("[data-no-paste]")) {
      event.preventDefault();
      showBlockedNotice();
    }
  });
})();
