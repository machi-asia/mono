import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import * as database from "@mono/database";
import { MediaLibrary, type MediaItem } from "./medialibrary";

const mockItems: MediaItem[] = [
  { id: "1", url: "https://bucket.supabase.co/media/photo1.jpg", name: "Photo 1.jpg", type: "image", size: 102400 },
  { id: "2", url: "https://bucket.supabase.co/media/document.pdf", name: "Report.pdf", type: "pdf", size: 204800 },
  { id: "3", url: "https://bucket.supabase.co/media/spec.docx", name: "Spec.docx", type: "docx", size: 51200 },
  { id: "4", url: "https://bucket.supabase.co/media/photo2.png", name: "Photo 2.png", type: "image", size: 307200 },
];

describe("MediaLibrary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders empty state when no items", () => {
    render(<MediaLibrary items={[]} />);
    expect(screen.getByText(/No media files found/i)).toBeInTheDocument();
  });

  it("renders media items with filter tabs", () => {
    render(<MediaLibrary items={mockItems} />);
    expect(screen.getByText("Photo 1.jpg")).toBeInTheDocument();
    expect(screen.getByText("Report.pdf")).toBeInTheDocument();
    expect(screen.getByText("Spec.docx")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /all/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /images/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /pdfs/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /docx/i })).toBeInTheDocument();
  });

  it("filters items by PDF type when PDF tab is clicked", () => {
    render(<MediaLibrary items={mockItems} />);
    const pdfTab = screen.getByRole("tab", { name: /pdfs/i });
    fireEvent.click(pdfTab);

    expect(screen.getByText("Report.pdf")).toBeInTheDocument();
    expect(screen.getByLabelText("Preview of Report.pdf")).toBeInTheDocument();
    expect(screen.queryByText("Photo 1.jpg")).not.toBeInTheDocument();
    expect(screen.queryByText("Spec.docx")).not.toBeInTheDocument();
  });

  it("filters items by DOCX type when DOCX tab is clicked", () => {
    render(<MediaLibrary items={mockItems} />);
    const docxTab = screen.getByRole("tab", { name: /docx/i });
    fireEvent.click(docxTab);

    expect(screen.getByText("Spec.docx")).toBeInTheDocument();
    expect(screen.queryByText("Photo 1.jpg")).not.toBeInTheDocument();
    expect(screen.queryByText("Report.pdf")).not.toBeInTheDocument();
  });

  it("filters items by image type when Images tab is clicked", () => {
    render(<MediaLibrary items={mockItems} />);
    const imageTab = screen.getByRole("tab", { name: /images/i });
    fireEvent.click(imageTab);

    expect(screen.getByText("Photo 1.jpg")).toBeInTheDocument();
    expect(screen.getByText("Photo 2.png")).toBeInTheDocument();
    expect(screen.queryByText("Report.pdf")).not.toBeInTheDocument();
  });

  it("handles pagination navigation", () => {
    render(<MediaLibrary items={mockItems} pageSize={2} />);
    expect(screen.getByText("Photo 1.jpg")).toBeInTheDocument();
    expect(screen.getByText("Report.pdf")).toBeInTheDocument();
    expect(screen.queryByText("Spec.docx")).not.toBeInTheDocument();

    const nextBtn = screen.getByRole("button", { name: /next page/i });
    fireEvent.click(nextBtn);

    expect(screen.getByText("Spec.docx")).toBeInTheDocument();
    expect(screen.getByText("Photo 2.png")).toBeInTheDocument();
    expect(screen.queryByText("Photo 1.jpg")).not.toBeInTheDocument();
  });

  it("opens modal on item click and displays public URL", () => {
    const handleSelect = vi.fn();
    render(<MediaLibrary items={mockItems} onSelect={handleSelect} />);

    fireEvent.click(screen.getByText("Report.pdf"));
    expect(handleSelect).toHaveBeenCalledWith(mockItems[1]);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();
    const urlInput = within(dialog).getByRole("textbox");
    expect(urlInput).toHaveValue("https://bucket.supabase.co/media/document.pdf");
  });

  it("allows copying the public bucket URL from modal", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: {
        writeText,
      },
    });

    render(<MediaLibrary items={mockItems} />);
    fireEvent.click(screen.getByText("Report.pdf"));

    const copyBtn = screen.getByRole("button", { name: /copy public link/i });
    fireEvent.click(copyBtn);

    expect(writeText).toHaveBeenCalledWith("https://bucket.supabase.co/media/document.pdf");
    await waitFor(() => {
      expect(screen.getByText("Copied!")).toBeInTheDocument();
    });
  });

  it("supports delete confirmation and calls onDelete", async () => {
    const handleDelete = vi.fn().mockResolvedValue(undefined);
    render(<MediaLibrary items={mockItems} onDelete={handleDelete} />);

    fireEvent.click(screen.getByText("Report.pdf"));
    const deleteBtn = screen.getByRole("button", { name: /delete media/i });

    // First click: prompts confirmation
    fireEvent.click(deleteBtn);
    expect(screen.getByText(/click to confirm delete/i)).toBeInTheDocument();
    expect(handleDelete).not.toHaveBeenCalled();

    // Second click: executes deletion
    fireEvent.click(deleteBtn);
    await waitFor(() => {
      expect(handleDelete).toHaveBeenCalledWith(mockItems[1]);
    });
  });

  it("renders upload button and triggers onUpload callback", async () => {
    const handleUpload = vi.fn();
    render(<MediaLibrary items={mockItems} onUpload={handleUpload} />);

    const input = screen.getByLabelText("Upload files input") as HTMLInputElement;
    const testFile = new File(["test content"], "document.pdf", { type: "application/pdf" });

    fireEvent.change(input, { target: { files: [testFile] } });
    await waitFor(() => {
      expect(handleUpload).toHaveBeenCalled();
    });
  });

  it("supports renaming an item and calls onRename", async () => {
    const handleRename = vi.fn().mockResolvedValue(undefined);
    render(<MediaLibrary items={mockItems} onRename={handleRename} />);

    fireEvent.click(screen.getByText("Report.pdf"));
    const renameTrigger = screen.getByRole("button", { name: /rename file/i });
    fireEvent.click(renameTrigger);

    const renameInput = screen.getByLabelText("Rename media item");
    fireEvent.change(renameInput, { target: { value: "Updated-Report.pdf" } });

    const saveBtn = screen.getByRole("button", { name: /save name/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(handleRename).toHaveBeenCalledWith(mockItems[1], "Updated-Report.pdf");
    });
  });

  it("switches to list mode and renders compact row layout", () => {
    const handleViewModeChange = vi.fn();
    render(<MediaLibrary items={mockItems} onViewModeChange={handleViewModeChange} />);

    const listModeBtn = screen.getByRole("button", { name: /list mode/i });
    fireEvent.click(listModeBtn);

    expect(handleViewModeChange).toHaveBeenCalledWith("list");
    expect(screen.getByRole("list", { name: "Media list" })).toBeInTheDocument();
    expect(screen.getByText("File")).toBeInTheDocument();
    expect(screen.getByText("Type")).toBeInTheDocument();
    expect(screen.getByText("Size")).toBeInTheDocument();
    expect(screen.getByText("Uploaded")).toBeInTheDocument();
    expect(screen.getByText("Photo 1.jpg")).toBeInTheDocument();
  });

  it("filters items using fuzzy search input", () => {
    render(<MediaLibrary items={mockItems} />);

    const searchInput = screen.getByLabelText("Search media files");
    fireEvent.change(searchInput, { target: { value: "rep" } });

    expect(screen.getByText("Report.pdf")).toBeInTheDocument();
    expect(screen.queryByText("Photo 1.jpg")).not.toBeInTheDocument();
    expect(screen.queryByText("Spec.docx")).not.toBeInTheDocument();

    // Clear search
    const clearBtn = screen.getByRole("button", { name: /clear search/i });
    fireEvent.click(clearBtn);

    expect(screen.getByText("Photo 1.jpg")).toBeInTheDocument();
    expect(screen.getByText("Report.pdf")).toBeInTheDocument();
    expect(screen.getByText("Spec.docx")).toBeInTheDocument();
  });

  it("renders popup variant trigger button and opens dialog when clicked", () => {
    const handleSelect = vi.fn();
    render(
      <MediaLibrary
        variant="popup"
        items={mockItems}
        triggerLabel="Choose Picture"
        modalTitle="Choose a Photo"
        onSelect={handleSelect}
      />
    );

    const triggerBtn = screen.getByRole("button", { name: "Choose Picture" });
    expect(triggerBtn).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Choose a Photo" })).not.toBeInTheDocument();

    // Click trigger to open popup
    fireEvent.click(triggerBtn);

    const popupDialog = screen.getByRole("dialog", { name: "Choose a Photo" });
    expect(popupDialog).toBeInTheDocument();
    expect(screen.getByText("Photo 1.jpg")).toBeInTheDocument();

    // Select an item in popup: invokes callback and closes popup
    fireEvent.click(screen.getByText("Photo 1.jpg"));
    expect(handleSelect).toHaveBeenCalledWith(mockItems[0]);
    expect(screen.queryByRole("dialog", { name: "Choose a Photo" })).not.toBeInTheDocument();
  });

  it("restricts items and tabs according to allowedTypes in popup mode", () => {
    render(
      <MediaLibrary
        variant="popup"
        isOpen={true}
        items={mockItems}
        allowedTypes={["image"]}
      />
    );

    expect(screen.getByText("Photo 1.jpg")).toBeInTheDocument();
    expect(screen.getByText("Photo 2.png")).toBeInTheDocument();
    expect(screen.queryByText("Report.pdf")).not.toBeInTheDocument();
    expect(screen.queryByText("Spec.docx")).not.toBeInTheDocument();
  });

  it("renders role badge and storage usage bar with byte-only capacity limit", () => {
    render(
      <MediaLibrary
        items={mockItems}
        role="member"
      />
    );

    expect(screen.getByText("MEMBER")).toBeInTheDocument();
    expect(screen.getByText("Storage Usage")).toBeInTheDocument();
    expect(screen.getByText(/650 KB \/ 5 MB/i)).toBeInTheDocument();
    expect(screen.queryByText(/\/ 25 items/i)).not.toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: /storage usage/i })).toBeInTheDocument();
  });

  it("displays guest storage byte limit without item count cap", () => {
    render(
      <MediaLibrary
        items={mockItems}
        role="guest"
      />
    );

    expect(screen.getByText("GUEST")).toBeInTheDocument();
    expect(screen.getByText(/650 KB \/ 1 MB/i)).toBeInTheDocument();
    expect(screen.queryByText(/\/ 5 items/i)).not.toBeInTheDocument();
  });

  it("supports inline 2-click delete inside popup modal in gallery and list views without closing popup", async () => {
    const handleSelect = vi.fn();
    const handleDelete = vi.fn().mockResolvedValue(undefined);
    const handleItemDeleted = vi.fn();

    render(
      <MediaLibrary
        variant="popup"
        isOpen={true}
        items={mockItems}
        allowedTypes={["image"]}
        modalTitle="Choose Your Watermark"
        onSelect={handleSelect}
        onDelete={handleDelete}
        onItemDeleted={handleItemDeleted}
      />
    );

    const dialog = screen.getByRole("dialog", { name: "Choose Your Watermark" });
    expect(within(dialog).getByText("Photo 1.jpg")).toBeInTheDocument();

    // First click on inline delete prompts confirmation without selecting or closing popup
    const deleteBtn = within(dialog).getByRole("button", { name: "Delete Photo 1.jpg" });
    fireEvent.click(deleteBtn);
    expect(handleSelect).not.toHaveBeenCalled();
    expect(handleDelete).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("button", { name: "Confirm delete Photo 1.jpg" })).toBeInTheDocument();

    // Second click deletes Photo 1.jpg, keeps popup open, and notifies onItemDeleted
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm delete Photo 1.jpg" }));
    await waitFor(() => {
      expect(handleDelete).toHaveBeenCalledWith(mockItems[0]);
      expect(handleItemDeleted).toHaveBeenCalledWith(mockItems[0]);
      expect(within(dialog).queryByText("Photo 1.jpg")).not.toBeInTheDocument();
    });
    expect(handleSelect).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Choose Your Watermark" })).toBeInTheDocument();

    // Switch to list mode and verify inline 2-click delete works there too
    fireEvent.click(within(dialog).getByRole("button", { name: /list mode/i }));
    const listDeleteBtn = within(dialog).getByRole("button", { name: "Delete Photo 2.png" });
    fireEvent.click(listDeleteBtn);
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm delete Photo 2.png" }));
    await waitFor(() => {
      expect(handleDelete).toHaveBeenCalledWith(mockItems[3]);
      expect(within(dialog).queryByText("Photo 2.png")).not.toBeInTheDocument();
    });
  });

  it("renders unlimited storage state for admin role", () => {
    render(
      <MediaLibrary
        items={mockItems}
        role="admin"
      />
    );

    expect(screen.getByText("ADMIN")).toBeInTheDocument();
    expect(screen.getByText(/Unlimited Cloud Storage/i)).toBeInTheDocument();
  });

  it("passes normalized role to uploadUserMedia in connected mode", async () => {
    const fakeSupabase = {} as ReturnType<typeof database.createClient>;
    const createClientSpy = vi.spyOn(database, "createClient").mockReturnValue(fakeSupabase);
    const listSpy = vi.spyOn(database, "listUserMedia").mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 100,
      totalPages: 1,
    });
    const usageSpy = vi.spyOn(database, "getUserMediaStorageUsage").mockResolvedValue({
      itemCount: 2,
      totalBytes: 2048,
    });
    const uploadSpy = vi.spyOn(database, "uploadUserMedia").mockResolvedValue({
      id: "uploaded-1",
      user_id: "user-pro-1",
      name: "doc.pdf",
      path: "users/user-pro-1/doc.pdf",
      url: "https://bucket.supabase.co/media/doc.pdf",
      type: "pdf",
      mime_type: "application/pdf",
      size: 128,
      created_at: "2026-12-31T00:00:00.000Z",
    });

    render(<MediaLibrary connected={true} userId="user-pro-1" role="pro" />);

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledTimes(1);
      expect(usageSpy).toHaveBeenCalledWith(fakeSupabase, "user-pro-1");
    });

    const input = screen.getByLabelText("Upload files input") as HTMLInputElement;
    const testFile = new File(["pdf bytes"], "doc.pdf", { type: "application/pdf" });
    fireEvent.change(input, { target: { files: [testFile] } });

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledWith(
        fakeSupabase,
        expect.objectContaining({
          userId: "user-pro-1",
          role: "pro",
        })
      );
    });

    createClientSpy.mockRestore();
    listSpy.mockRestore();
    usageSpy.mockRestore();
    uploadSpy.mockRestore();
  });

  it("refetches fresh media and usage whenever the connected popup opens", async () => {
    const fakeSupabase = {} as ReturnType<typeof database.createClient>;
    const createClientSpy = vi.spyOn(database, "createClient").mockReturnValue(fakeSupabase);
    const listSpy = vi
      .spyOn(database, "listUserMedia")
      .mockResolvedValueOnce({
        items: [
          {
            id: "db-1",
            user_id: "user-1",
            name: "old-wm.png",
            path: "users/user-1/old-wm.png",
            url: "https://bucket.supabase.co/media/old-wm.png",
            type: "image",
            mime_type: "image/png",
            size: 1024,
            created_at: "2026-12-31T00:00:00.000Z",
          },
        ],
        total: 1,
        page: 1,
        pageSize: 100,
        totalPages: 1,
      })
      .mockResolvedValueOnce({
        items: [],
        total: 0,
        page: 1,
        pageSize: 100,
        totalPages: 1,
      });
    const usageSpy = vi
      .spyOn(database, "getUserMediaStorageUsage")
      .mockResolvedValueOnce({ itemCount: 1, totalBytes: 1024 })
      .mockResolvedValueOnce({ itemCount: 0, totalBytes: 0 });

    const { rerender } = render(
      <MediaLibrary
        variant="popup"
        isOpen={false}
        connected={true}
        userId="user-1"
        role="guest"
      />
    );

    expect(listSpy).not.toHaveBeenCalled();
    expect(usageSpy).not.toHaveBeenCalled();

    rerender(
      <MediaLibrary
        variant="popup"
        isOpen={true}
        connected={true}
        userId="user-1"
        role="guest"
      />
    );

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledTimes(1);
      expect(usageSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText("old-wm.png")).toBeInTheDocument();
    });

    // Close popup, then re-open -> should refetch and reflect backend deletion
    rerender(
      <MediaLibrary
        variant="popup"
        isOpen={false}
        connected={true}
        userId="user-1"
        role="guest"
      />
    );
    rerender(
      <MediaLibrary
        variant="popup"
        isOpen={true}
        connected={true}
        userId="user-1"
        role="guest"
      />
    );

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledTimes(2);
      expect(usageSpy).toHaveBeenCalledTimes(2);
      expect(screen.queryByText("old-wm.png")).not.toBeInTheDocument();
      expect(screen.getByText(/No media files found/i)).toBeInTheDocument();
    });

    createClientSpy.mockRestore();
    listSpy.mockRestore();
    usageSpy.mockRestore();
  });
});
