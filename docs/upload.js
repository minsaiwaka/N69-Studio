"use strict";
// No pairing material is persisted. A transfer is only started by an explicit click.
(() => {
  let session,
    rows,
    busy = false;
  const available = () =>
    window.isSecureContext && navigator.bluetooth?.requestDevice;
  const connected = () => session?.verified && !session.closed;
  function status(s, failed = false) {
    $("bandStatus").textContent = s;
    $("bandStatus").classList.toggle("failed", failed);
  }
  function render() {
    const paired = !!connected();
    $("bandAdd").hidden = !active.art.blank;
    $("pairBox").hidden = paired;
    $("confirmBox").hidden = !paired;
    $("bandAction").innerHTML =
      icon("bluetooth") + (paired ? "Upload to band" : "Connect band");
    $("state").textContent = paired ? "Connected" : "Disconnected";
    $("state").classList.toggle("linked", paired);
    $("connect").textContent = paired ? "Manage" : "Connect";
    $("restore").hidden = !paired;
    $("bandAction").disabled = busy || !available();
    $("close").disabled = busy;
    $("restore").disabled = busy;
    $("disconnect").disabled = busy;
    $("key").disabled = busy;
    $("keyFile").disabled = busy;
    $("bandBase").disabled = busy;
    $("allowReplace").disabled = busy;
    if (!available()) {
      $("pairBox").hidden = true;
      status(
        "Web Bluetooth is unavailable. Open this page in Chrome or Edge on a Bluetooth-enabled computer.",
        true,
      );
    }
    if (paired) {
      $("baseNote").hidden = !!base;
      try {
        const plan = Band.plan(rows);
        $("consent").hidden = !plan.old;
        $("switchNote").textContent = plan.switchFirst
          ? "Your band will switch to a built-in face before installation."
          : "";
        if (active.art.blank || (plan.old && !$("allowReplace").checked))
          $("bandAction").disabled = true;
      } catch (e) {
        status(e.message, true);
        $("bandAction").disabled = true;
      }
    }
  }
  function open() {
    $("allowReplace").checked = false;
    $("progress").hidden = true;
    $("mini").getContext("2d").drawImage(strip(false), 0, 0);
    status("");
    render();
    modal("band", "Upload to band");
  }
  $("bandAdd").onclick = () => {
    $("modal").close();
    $("images").click();
  };
  $("send").onclick = $("connect").onclick = open;
  $("keyFile").onclick = () => $("credentials").click();
  $("credentials").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      if (file.size > 16384) throw Error();
      const json = JSON.parse(await file.text());
      const key = String(json.auth_key || json.authKey || "").replace(
        /[:\s-]/g,
        "",
      );
      if (!/^[a-f0-9]{32}$/i.test(key)) throw Error();
      if ($("modal").open && !$("bandBox").hidden) {
        $("key").value = key;
        status("Key loaded locally.");
      }
    } catch {
      status("Choose a JSON file containing your band’s auth_key.", true);
    }
  };
  $("bandBase").onclick = () => $("localBase").click();
  const readBase = $("localBase").onchange;
  $("localBase").onchange = async (e) => {
    if (!e.target.files.length) return;
    if (!$("bandBox").hidden) status("Checking base…");
    await readBase(e);
    if (!$("bandBox").hidden) {
      render();
      status(base ? "Base verified." : $("status").textContent, !base);
    }
  };
  $("allowReplace").onchange = render;
  $("modal").addEventListener("cancel", (e) => {
    if (busy) e.preventDefault();
  });
  $("modal").addEventListener("close", () => {
    $("key").value = "";
  });
  $("disconnect").onclick = () => {
    session.close();
    session = null;
    render();
    status("Disconnected.");
  };
  $("restore").onclick = () =>
    operate(async () => {
      status("Switching to a built-in face…");
      rows = await session.restore();
      status("Built-in face active. No files were deleted.");
    });
  function report(label, pct) {
    if (pct !== undefined) {
      $("progress").hidden = false;
      $("progress").value = pct;
    }
    status(label + (pct != null ? " " + pct + "%" : ""));
  }
  async function operate(fn) {
    if (busy) return;
    busy = true;
    render();
    $("progress").hidden = true;
    try {
      await fn();
    } catch (err) {
      const message =
        err.name === "NotFoundError"
          ? "No band selected or compatible service found. Check Bluetooth and try again."
          : err.message;
      if (connected()) {
        try {
          rows = await session.list();
        } catch {
          session.close();
        }
      }
      status(message || "Could not reach the band. Try again.", true);
    } finally {
      busy = false;
      $("allowReplace").checked = false;
      render();
    }
  }
  async function connect() {
    const hex = $("key")
      .value.trim()
      .replace(/^0x/i, "")
      .replace(/[:\s-]/g, "");
    if (!/^[a-f0-9]{32}$/i.test(hex)) {
      status("Enter the 32-character auth key for your paired band.", true);
      return;
    }
    const secret = Uint8Array.from(hex.match(/../g), (v) => parseInt(v, 16));
    $("key").value = "";
    try {
      status("Choose your band in the Bluetooth dialog.");
      const device = await navigator.bluetooth.requestDevice({
        filters: [
          { namePrefix: "Redmi Smart Band 3" },
          { namePrefix: "REDMI Smart Band 3" },
          { services: [0xfe95] },
        ],
        optionalServices: [0xfe95],
      });
      session = new Band.Session(device, (e) => {
        if (!busy) {
          render();
          status(e.message, true);
        }
      });
      rows = await session.connect(secret, report);
      status("Model and firmware verified.");
    } finally {
      secret.fill(0);
    }
  }
  async function upload() {
    const replace = $("allowReplace").checked && !$("consent").hidden;
    status("Preparing your watch face…");
    if (!base) {
      try {
        base = await Native.download();
      } catch {
        throw Error(
          "Could not fetch the base. Choose a local dial65_seventy-six.bin instead.",
        );
      }
    }
    const data = await Native.build(base, nativeAssets());
    rows = await session.upload(data, replace, report);
  }
  $("bandAction").onclick = () => operate(connected() ? upload : connect);
  $("key").onkeydown = (e) => {
    if (e.key === "Enter" && !busy) $("bandAction").click();
  };
  window.addEventListener("beforeunload", (e) => {
    if (busy) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  window.addEventListener("pagehide", () => session?.close());
})();
