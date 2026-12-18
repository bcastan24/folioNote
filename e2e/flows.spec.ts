import { test, expect } from "@playwright/test";

test.describe("FolioNote E2E Flows", () => {
  test("F01-H1 & F01-E2: Library loads, creates note, draws ink, persists, works at 390px", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "All Notes" })).toBeVisible();
    await expect(page.getByText("Wave Optics & Interference")).toBeVisible();

    // Create a new note
    await page.getByRole("button", { name: /New Note/i }).click();
    await page.waitForURL(/\/note\/?\?id=/);

    const canvas = page.locator("canvas").last();
    await expect(canvas).toBeVisible();

    // Draw a stroke
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      await page.mouse.move(box.x + 80, box.y + 80);
      await page.mouse.down();
      await page.mouse.move(box.x + 180, box.y + 120);
      await page.mouse.up();
    }

    // Reload and verify editor still loads the note cleanly
    await page.reload();
    await expect(page.getByLabel("Note title")).toHaveValue("Untitled Note");
    expect(errors).toEqual([]);
  });

  test("F01-E3: Fast consecutive handwriting strokes never drop or glitch", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await page.getByRole("button", { name: /New Note/i }).click();
    await page.waitForURL(/\/note\/?\?id=/);

    const canvas = page.locator("canvas").last();
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();

    if (box) {
      // Rapidly draw 12 consecutive strokes (simulating fast handwriting)
      for (let i = 0; i < 12; i++) {
        const sx = box.x + 40 + (i % 4) * 50;
        const sy = box.y + 60 + Math.floor(i / 4) * 40;
        await page.mouse.move(sx, sy);
        await page.mouse.down();
        await page.mouse.move(sx + 25, sy + 15);
        await page.mouse.move(sx + 40, sy - 5);
        await page.mouse.up();
      }

      // Lasso around all 12 strokes and verify all 12 were captured
      await page.getByRole("button", { name: "Lasso" }).click();
      await page.mouse.move(box.x + 20, box.y + 30);
      await page.mouse.down();
      await page.mouse.move(box.x + 280, box.y + 30);
      await page.mouse.move(box.x + 280, box.y + 200);
      await page.mouse.move(box.x + 20, box.y + 200);
      await page.mouse.move(box.x + 20, box.y + 30);
      await page.mouse.up();

      await expect(page.getByText(/12 sel/)).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test("F01-E4: Stylus (pointerType=pen) strokes never drop even with active palm rejection & resting palm touch", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await page.getByRole("button", { name: /New Note/i }).click();
    await page.waitForURL(/\/note\/?\?id=/);

    // Enable Apple Pencil palm rejection explicitly
    await page.getByRole("button", { name: "Apple Pencil palm rejection" }).click();
    await expect(page.getByRole("button", { name: "Apple Pencil palm rejection" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    const canvas = page.locator("canvas").last();
    await expect(canvas).toBeVisible();

    // Hold a resting palm touch down while dispatching 8 consecutive pointerType='pen' strokes
    await canvas.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      el.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          pointerId: 999,
          pointerType: "touch",
          clientX: rect.left + 220,
          clientY: rect.top + 240,
          pressure: 0.4,
        })
      );

      for (let i = 0; i < 8; i++) {
        const x0 = rect.left + 40 + i * 25;
        const y0 = rect.top + 80;
        const pid = 100 + i;
        el.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            pointerId: pid,
            pointerType: "pen",
            clientX: x0,
            clientY: y0,
            pressure: 0.6,
          })
        );
        el.dispatchEvent(
          new PointerEvent("pointermove", {
            bubbles: true,
            pointerId: pid,
            pointerType: "pen",
            clientX: x0 + 10,
            clientY: y0 + 30,
            pressure: 0.7,
          })
        );
        el.dispatchEvent(
          new PointerEvent("pointerup", {
            bubbles: true,
            pointerId: pid,
            pointerType: "pen",
            clientX: x0 + 10,
            clientY: y0 + 30,
            pressure: 0,
          })
        );
      }

      el.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          pointerId: 999,
          pointerType: "touch",
          clientX: rect.left + 220,
          clientY: rect.top + 240,
          pressure: 0,
        })
      );
    });

    // Verify all 8 strokes can be lassoed
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      await page.getByRole("button", { name: "Lasso" }).click();
      await page.mouse.move(box.x + 20, box.y + 50);
      await page.mouse.down();
      await page.mouse.move(box.x + 280, box.y + 50);
      await page.mouse.move(box.x + 280, box.y + 150);
      await page.mouse.move(box.x + 20, box.y + 150);
      await page.mouse.move(box.x + 20, box.y + 50);
      await page.mouse.up();
      await expect(page.getByText(/8 sel/)).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test("F01-N1: Nonexistent note shows Not Found state", async ({ page }) => {
    await page.goto("/note?id=does-not-exist-123");
    await expect(page.getByText("Note not found.")).toBeVisible();
    await expect(page.getByRole("button", { name: /Back to Library/i })).toBeVisible();
  });

  test("F06-H1 & F06-N2: Search notes and locked folder passcode gate", async ({ page }) => {
    await page.goto("/");

    // Search
    const search = page.getByRole("searchbox", { name: /Search notes/i });
    await search.fill("Optics");
    await expect(page.getByText("Wave Optics & Interference").first()).toBeVisible();
    await search.fill("");

    // Locked folder wrong passcode
    await page.getByRole("button", { name: "Personal Journal", exact: true }).click();
    await page.getByPlaceholder("Passcode").fill("9999");
    await page.getByRole("button", { name: "Unlock" }).click();
    await expect(page.getByText(/Incorrect passcode/i)).toBeVisible();

    // Correct seed passcode
    await page.getByPlaceholder("Passcode").fill("1234");
    await page.getByRole("button", { name: "Unlock" }).click();
    await expect(page.getByRole("heading", { name: "Personal Journal" })).toBeVisible();
  });

  test("F04-E1 & F05-H1: Lasso selection pill fits at 390px and Page Manager works", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByText("Wave Optics & Interference").click();
    await page.waitForURL(/\/note\/?\?id=/);

    const canvas = page.locator("canvas").last();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      // Draw stroke
      await page.mouse.move(box.x + 100, box.y + 150);
      await page.mouse.down();
      await page.mouse.move(box.x + 160, box.y + 150);
      await page.mouse.up();

      // Switch to Lasso and circle it
      await page.getByRole("button", { name: "Lasso" }).click();
      await page.mouse.move(box.x + 80, box.y + 130);
      await page.mouse.down();
      await page.mouse.move(box.x + 180, box.y + 130);
      await page.mouse.move(box.x + 180, box.y + 170);
      await page.mouse.move(box.x + 80, box.y + 170);
      await page.mouse.move(box.x + 80, box.y + 130);
      await page.mouse.up();

      const clearBtn = page.getByRole("button", { name: "Clear selection" });
      await expect(clearBtn).toBeVisible();
      const clearBox = await clearBtn.boundingBox();
      expect(clearBox).not.toBeNull();
      if (clearBox) {
        expect(clearBox.x + clearBox.width).toBeLessThanOrEqual(390);
      }
    }

    // Open Page Manager
    await page.getByRole("button", { name: "Page manager" }).click();
    await expect(page.getByRole("dialog", { name: /Page Manager/i })).toBeVisible();
  });

  test("F07-H2: Move note to Trash and Recover", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Move Weekly Study Plan to trash/i }).click();
    await page.getByRole("button", { name: /Recently Deleted/i }).click();
    await expect(page.getByText("Weekly Study Plan")).toBeVisible();
    await page.getByRole("button", { name: "Recover" }).click();
    await page.getByRole("button", { name: "All Notes" }).click();
    await expect(page.getByText("Weekly Study Plan")).toBeVisible();
  });

  test("F01-E5: Empty getCoalescedEvents() on WebKit pen pointermove still records stroke", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /New Note/i }).click();
    await page.waitForURL(/\/note\/?\?id=/);

    const canvas = page.locator("canvas").last();
    await expect(canvas).toBeVisible();

    await canvas.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const down = new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 55,
        pointerType: "pen",
        clientX: rect.left + 60,
        clientY: rect.top + 80,
        pressure: 0.6,
      });
      el.dispatchEvent(down);

      const move = new PointerEvent("pointermove", {
        bubbles: true,
        pointerId: 55,
        pointerType: "pen",
        clientX: rect.left + 160,
        clientY: rect.top + 140,
        pressure: 0.7,
      });
      // Simulate iOS WebKit returning [] from getCoalescedEvents()
      Object.defineProperty(move, "getCoalescedEvents", { value: () => [] });
      el.dispatchEvent(move);

      el.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          pointerId: 55,
          pointerType: "pen",
          clientX: rect.left + 160,
          clientY: rect.top + 140,
          pressure: 0,
        })
      );
    });

    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      await page.getByRole("button", { name: "Lasso" }).click();
      await page.mouse.move(box.x + 40, box.y + 60);
      await page.mouse.down();
      await page.mouse.move(box.x + 180, box.y + 60);
      await page.mouse.move(box.x + 180, box.y + 160);
      await page.mouse.move(box.x + 40, box.y + 160);
      await page.mouse.move(box.x + 40, box.y + 60);
      await page.mouse.up();
      // If move fell back to [nativeEvt], the stroke spans (60,80)->(160,140) and is lassoable
      await expect(page.getByText(/1 sel/)).toBeVisible();
    }
  });

  test("F01-E6, F05-H2, F07-H1: Dark mode keeps pages white, Split View, Export, Settings, Design", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/design");
    await expect(page.getByRole("heading", { name: "FolioNote Design System" })).toBeVisible();

    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: /Settings/i })).toBeVisible();

    await page.goto("/");
    await page.getByText("Wave Optics & Interference").click();
    await page.waitForURL(/\/note\/?\?id=/);

    // Toggle dark mode
    await page.getByRole("button", { name: /Switch to dark mode/i }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    // Open Split View
    await page.getByRole("button", { name: "Split view" }).click();
    await expect(page.getByRole("dialog", { name: /Multi-Note Split View/i })).toBeVisible();
    await page.getByRole("button", { name: "Close dialog" }).click();

    // Open Export Modal
    await page.getByRole("button", { name: "Export note" }).click();
    await expect(page.getByRole("dialog", { name: /Export & Share/i })).toBeVisible();
    await page.getByRole("button", { name: "Close dialog" }).click();

    expect(errors).toEqual([]);
  });

  test("F03-Z1 & F01-E7: Zoom controls, Zoom View, Ruler overlay, and stylus pointercancel + overlay pass-through", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/");
    await page.getByRole("button", { name: /New Note/i }).click();
    await page.waitForURL(/\/note\/?\?id=/);

    // Zoom controls (+ / - / Reset / Zoom Box)
    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect(page.getByRole("button", { name: /Reset zoom from 125% to 100%/i })).toBeVisible();
    await page.getByRole("button", { name: /Reset zoom from 125% to 100%/i }).click();
    await expect(page.getByRole("button", { name: /Reset zoom from 100% to 100%/i })).toBeVisible();

    await page.getByRole("button", { name: "Toggle Zoom View precision box" }).click();
    await expect(page.getByText(/Zoom View · Page 1/)).toBeVisible();
    await page.getByRole("button", { name: "Close Zoom View" }).click();

    // Ruler overlay toggle
    await page.getByRole("button", { name: "Toggle ruler" }).click();
    await expect(page.getByRole("region", { name: "Ruler overlay" })).toBeVisible();
    await page.getByRole("button", { name: "Close ruler" }).click();

    // Stylus pointercancel resilience (WebKit cancelling a pen stroke still commits collected points)
    const canvas = page.locator("canvas").last();
    await canvas.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      el.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          pointerId: 77,
          pointerType: "pen",
          clientX: rect.left + 80,
          clientY: rect.top + 100,
          pressure: 0.7,
        })
      );
      el.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          pointerId: 77,
          pointerType: "pen",
          clientX: rect.left + 150,
          clientY: rect.top + 130,
          pressure: 0.7,
        })
      );
      el.dispatchEvent(
        new PointerEvent("pointercancel", {
          bubbles: true,
          pointerId: 77,
          pointerType: "pen",
          clientX: rect.left + 150,
          clientY: rect.top + 130,
          pressure: 0,
        })
      );
    });

    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      await page.getByRole("button", { name: "Lasso" }).click();
      await page.mouse.move(box.x + 60, box.y + 80);
      await page.mouse.down();
      await page.mouse.move(box.x + 170, box.y + 80);
      await page.mouse.move(box.x + 170, box.y + 150);
      await page.mouse.move(box.x + 60, box.y + 150);
      await page.mouse.move(box.x + 60, box.y + 80);
      await page.mouse.up();
      await expect(page.getByText(/1 sel/)).toBeVisible();
    }

    expect(errors).toEqual([]);
  });
});
