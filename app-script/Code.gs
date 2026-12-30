
/**
 * Chuyển dữ liệu người dùng thành văn bản an toàn
 * trước khi ghi vào Google Sheets.
 */
function safeSheetText(value) {
  const text = String(value ?? "");

  if (/^[=+\-@]/.test(text)) {
    return "'" + text;
  }

  return text;
}


/**
 * Tạo lỗi có thể hiển thị cho người dùng.
 * doPost() trả nguyên errorCode và message của lỗi này.
 *
 * Lỗi cấu hình/nội bộ (thiếu Sheet, thiếu cột...) vẫn dùng new Error():
 * chi tiết chỉ được ghi vào log, không trả ra ngoài.
 *
 * errorCode: INVALID_INPUT, UNAUTHORIZED, FORBIDDEN, NOT_FOUND, CONFLICT.
 */
function apiError_(errorCode, message) {
  const error = new Error(message);
  error.errorCode = errorCode;
  return error;
}


/**
 * Chuyển lỗi thành kết quả trả về cho Next.js.
 */
function toErrorResult_(error) {
  if (error && error.errorCode) {
    return {
      success: false,
      errorCode: error.errorCode,
      message: error.message
    };
  }

  const detail = String((error && error.message) || error);

  console.error("doPost error:", detail, (error && error.stack) || "");

  // LockService.waitLock() hết thời gian chờ.
  if (/lock timeout|holding the lock/i.test(detail)) {
    return {
      success: false,
      errorCode: "BUSY",
      message: "Hệ thống đang bận xử lý yêu cầu khác. Vui lòng thử lại sau ít phút."
    };
  }

  return {
    success: false,
    errorCode: "SYSTEM_ERROR",
    message: "Hệ thống gặp sự cố khi xử lý yêu cầu. Vui lòng thử lại sau hoặc liên hệ quản trị viên."
  };
}


/**
 * Góp ý chỉ được công khai khi đã giải quyết và IsPublic = TRUE.
 */
function isFeedbackPublic_(status, isPublic) {
  return (
    String(status || "").trim().toUpperCase() === "RESOLVED" &&
    (
      isPublic === true ||
      String(isPublic).trim().toUpperCase() === "TRUE"
    )
  );
}


/**
 * Phiên bản cache của danh sách công khai.
 * Đổi phiên bản để các kết quả cũ không còn được sử dụng.
 */
function getPublicFeedbackCacheVersion_() {
  return CacheService.getScriptCache()
    .get("PUBLIC_FEEDBACK_VERSION") || "0";
}

function invalidatePublicFeedbackCache_() {
  try {
    // Kết quả danh sách chỉ được cache 60 giây nên 10 phút là đủ.
    CacheService.getScriptCache().put(
      "PUBLIC_FEEDBACK_VERSION",
      Utilities.getUuid(),
      600
    );
  } catch (error) {
    console.warn("Unable to invalidate public feedback cache:", error);
  }
}


/**
 * Kiểm tra Apps Script có truy cập được Spreadsheet
 * và các Sheet cần thiết hay không.
 */
function testConnection() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();

  if (!spreadsheet) {
    throw new Error("Không tìm thấy Spreadsheet.");
  }

  const requiredSheets = Object.values(CONFIG.SHEETS);

  const existingSheets = spreadsheet
    .getSheets()
    .map(sheet => sheet.getName());

  const missingSheets = requiredSheets.filter(
    name => !existingSheets.includes(name)
  );

  const result = {
    success: missingSheets.length === 0,
    spreadsheetName: spreadsheet.getName(),
    spreadsheetId: spreadsheet.getId(),
    existingSheets: existingSheets,
    missingSheets: missingSheets,
    version: CONFIG.VERSION
  };

  console.log(JSON.stringify(result, null, 2));

  if (missingSheets.length > 0) {
    throw new Error(
      "Thiếu các Sheet: " + missingSheets.join(", ")
    );
  }

  return result;
}


/**
 * Đọc danh sách Mailbox đang hoạt động.
 * Chỉ trả về các trường cần thiết cho người gửi góp ý.
 */
function listActiveMailboxes() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = spreadsheet.getSheetByName(CONFIG.SHEETS.MAILBOXES);

  if (!sheet) {
    throw new Error("Không tìm thấy Sheet Mailboxes.");
  }

  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return [];
  }

  const headers = values[0].map(header => String(header).trim());

  const requiredHeaders = [
    "MailboxID",
    "Name",
    "Description",
    "Location",
    "Status"
  ];

  const missingHeaders = requiredHeaders.filter(
    header => !headers.includes(header)
  );

  if (missingHeaders.length > 0) {
    throw new Error(
      "Thiếu cột trong Mailboxes: " + missingHeaders.join(", ")
    );
  }

  const columnIndex = {};

  headers.forEach((header, index) => {
    columnIndex[header] = index;
  });

  return values.slice(1)
    .filter(row => {
      const status = String(
        row[columnIndex.Status]
      ).trim().toLowerCase();

      return status === "active";
    })
    .map(row => ({
      mailboxId: String(row[columnIndex.MailboxID]).trim(),
      name: String(row[columnIndex.Name]).trim(),
      description: String(row[columnIndex.Description]).trim(),
      location: String(row[columnIndex.Location]).trim()
    }))
    .filter(mailbox => mailbox.mailboxId !== "");
}


/**
 * Lấy thông tin cấu trúc Sheet MAILBOXES.
 * Giữ nguyên 5 cột hiện tại.
 */
function getMailboxManagementSheetInfo_() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = spreadsheet.getSheetByName(CONFIG.SHEETS.MAILBOXES);

  if (!sheet) {
    throw new Error("Không tìm thấy Sheet Mailboxes.");
  }

  const lastColumn = sheet.getLastColumn();

  if (lastColumn < 1) {
    throw new Error("Sheet Mailboxes chưa có tiêu đề.");
  }

  const headers = sheet
    .getRange(1, 1, 1, lastColumn)
    .getValues()[0]
    .map(value => String(value).trim());

  const requiredHeaders = [
    "MailboxID",
    "Name",
    "Description",
    "Location",
    "Status"
  ];

  const missing = requiredHeaders.filter(
    header => !headers.includes(header)
  );

  if (missing.length > 0) {
    throw new Error(
      "Thiếu cột trong Mailboxes: " + missing.join(", ")
    );
  }

  const indexes = {};

  headers.forEach((header, index) => {
    indexes[header] = index;
  });

  return {
    sheet: sheet,
    headers: headers,
    indexes: indexes
  };
}


/**
 * Lấy toàn bộ hòm thư dành cho ADMIN và STAFF.
 * Bao gồm thống kê tổng số góp ý và số góp ý theo trạng thái.
 */
function listAdminMailboxes(input) {
  input = input || {};

  requireActiveFeedbackOperator_(input.actorUserId);

  const mailboxInfo = getMailboxManagementSheetInfo_();
  const feedbackSheet = SpreadsheetApp
    .getActiveSpreadsheet()
    .getSheetByName(CONFIG.SHEETS.FEEDBACKS);

  if (!feedbackSheet) {
    throw new Error("Không tìm thấy Sheet Feedbacks.");
  }

  const mailboxValues = mailboxInfo.sheet.getDataRange().getValues();
  const feedbackValues = feedbackSheet.getDataRange().getValues();

  const mi = mailboxInfo.indexes;

  const feedbackHeaders = feedbackValues.length
    ? feedbackValues[0].map(value => String(value).trim())
    : [];

  const feedbackMailboxIndex = feedbackHeaders.indexOf("MailboxID");
  const feedbackStatusIndex = feedbackHeaders.indexOf("Status");

  if (feedbackMailboxIndex === -1 || feedbackStatusIndex === -1) {
    throw new Error(
      "Sheet Feedbacks thiếu cột MailboxID hoặc Status."
    );
  }

  // Tạo thống kê theo MailboxID.
  const statsMap = {};

  for (let i = 1; i < feedbackValues.length; i++) {
    const row = feedbackValues[i];

    const mailboxId = String(
      row[feedbackMailboxIndex] || ""
    ).trim();

    if (!mailboxId) continue;

    if (!statsMap[mailboxId]) {
      statsMap[mailboxId] = {
        total: 0,
        NEW: 0,
        RECEIVED: 0,
        IN_PROGRESS: 0,
        RESOLVED: 0,
        REJECTED: 0
      };
    }

    const stats = statsMap[mailboxId];

    stats.total++;

    const status = String(
      row[feedbackStatusIndex] || ""
    ).trim().toUpperCase();

    if (Object.prototype.hasOwnProperty.call(stats, status)) {
      stats[status]++;
    }
  }

  const items = mailboxValues.slice(1)
    .map(row => {
      const mailboxId = String(
        row[mi.MailboxID] || ""
      ).trim();

      if (!mailboxId) return null;

      return {
        mailboxId: mailboxId,
        name: String(row[mi.Name] || ""),
        description: String(row[mi.Description] || ""),
        location: String(row[mi.Location] || ""),
        status: String(row[mi.Status] || "").trim().toUpperCase(),
        stats: statsMap[mailboxId] || {
          total: 0,
          NEW: 0,
          RECEIVED: 0,
          IN_PROGRESS: 0,
          RESOLVED: 0,
          REJECTED: 0
        }
      };
    })
    .filter(Boolean);

  // Hòm thư mới nhất trước.
  items.reverse();

  return {
    success: true,
    total: items.length,
    items: items
  };
}


/**
 * Tạo hòm thư mới.
 * ADMIN và STAFF đều được phép.
 */

/**
 * Tạo hòm thư mới.
 * ADMIN và STAFF đều được phép.
 * Mã hòm thư theo định dạng BOX0001, BOX0002...
 */
function createMailbox(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw apiError_("INVALID_INPUT", "Dữ liệu tạo hòm thư không hợp lệ.");
  }

  const operator = requireActiveFeedbackOperator_(
    input.actorUserId
  );

  const name = String(input.name || "").trim();
  const description = String(input.description || "").trim();
  const location = String(input.location || "").trim();

  if (!name) {
    throw apiError_("INVALID_INPUT", "Vui lòng nhập tên hòm thư.");
  }

  if (!location) {
    throw apiError_("INVALID_INPUT", "Vui lòng nhập địa điểm hòm thư.");
  }

  if (name.length > 200) {
    throw apiError_("INVALID_INPUT", "Tên hòm thư không được vượt quá 200 ký tự.");
  }

  if (location.length > 300) {
    throw apiError_("INVALID_INPUT", "Địa điểm không được vượt quá 300 ký tự.");
  }

  if (description.length > 1000) {
    throw apiError_("INVALID_INPUT", "Mô tả không được vượt quá 1000 ký tự.");
  }

  const info = getMailboxManagementSheetInfo_();
  const sheet = info.sheet;
  const indexes = info.indexes;

  const lock = LockService.getScriptLock();
  let lockAcquired = false;

  try {
    lock.waitLock(10000);
    lockAcquired = true;

    // Đọc tất cả mã Mailbox hiện có.
    const existingIds = new Set();
    let maxNumber = 0;

    const lastRow = sheet.getLastRow();

    if (lastRow >= 2) {
      const ids = sheet
        .getRange(
          2,
          indexes.MailboxID + 1,
          lastRow - 1,
          1
        )
        .getValues();

      ids.forEach(row => {
        const id = String(row[0] || "")
          .trim()
          .toUpperCase();

        if (!id) return;

        existingIds.add(id);

        // Chỉ xét các mã theo dạng BOX + số.
        const match = id.match(/^BOX(\d+)$/);

        if (match) {
          const number = Number(match[1]);

          if (Number.isSafeInteger(number)) {
            maxNumber = Math.max(maxNumber, number);
          }
        }
      });
    }

    // Tăng số thứ tự và giữ đủ 4 chữ số.
    const nextNumber = maxNumber + 1;

    if (nextNumber > 9999) {
      throw apiError_(
        "CONFLICT",
        "Đã vượt quá số lượng mã Mailbox BOX9999."
      );
    }

    const mailboxId =
      "BOX" + String(nextNumber).padStart(4, "0");

    // Kiểm tra trùng mã trước khi ghi.
    if (existingIds.has(mailboxId)) {
      throw apiError_(
        "CONFLICT",
        "Mã Mailbox đã tồn tại. Vui lòng thử lại."
      );
    }

    // Giữ nguyên cấu trúc các cột hiện tại.
    const newRow = new Array(info.headers.length).fill("");

    newRow[indexes.MailboxID] = mailboxId;
    newRow[indexes.Name] = safeSheetText(name);
    newRow[indexes.Description] = safeSheetText(description);
    newRow[indexes.Location] = safeSheetText(location);
    newRow[indexes.Status] = "ACTIVE";

    sheet.appendRow(newRow);

    return {
      success: true,
      message: "Tạo hòm thư thành công.",
      mailbox: {
        mailboxId: mailboxId,
        name: name,
        description: description,
        location: location,
        status: "ACTIVE"
      },
      createdBy: operator.userId
    };

  } finally {
    if (lockAcquired) {
      lock.releaseLock();
    }
  }
}

/**
 * Cập nhật thông tin hòm thư.
 * Không cho phép thay đổi MailboxID.
 */
function updateMailbox(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw apiError_("INVALID_INPUT", "Dữ liệu cập nhật không hợp lệ.");
  }

  requireActiveFeedbackOperator_(input.actorUserId);

  const mailboxId = String(input.mailboxId || "").trim();
  const name = String(input.name || "").trim();
  const description = String(input.description || "").trim();
  const location = String(input.location || "").trim();
  const status = String(input.status || "").trim().toUpperCase();

  if (!mailboxId) {
    throw apiError_("INVALID_INPUT", "Thiếu mã hòm thư.");
  }

  if (!name) {
    throw apiError_("INVALID_INPUT", "Vui lòng nhập tên hòm thư.");
  }

  if (!location) {
    throw apiError_("INVALID_INPUT", "Vui lòng nhập địa điểm hòm thư.");
  }

  if (!["ACTIVE", "INACTIVE"].includes(status)) {
    throw apiError_("INVALID_INPUT", "Trạng thái hòm thư không hợp lệ.");
  }

  if (name.length > 200) {
    throw apiError_("INVALID_INPUT", "Tên hòm thư không được vượt quá 200 ký tự.");
  }

  if (location.length > 300) {
    throw apiError_("INVALID_INPUT", "Địa điểm không được vượt quá 300 ký tự.");
  }

  if (description.length > 1000) {
    throw apiError_("INVALID_INPUT", "Mô tả không được vượt quá 1000 ký tự.");
  }

  const info = getMailboxManagementSheetInfo_();
  const sheet = info.sheet;
  const indexes = info.indexes;

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    const lastRow = sheet.getLastRow();

    if (lastRow < 2) {
      throw apiError_("NOT_FOUND", "Không tìm thấy hòm thư.");
    }

    const ids = sheet
      .getRange(2, indexes.MailboxID + 1, lastRow - 1, 1)
      .getValues();

    const foundIndex = ids.findIndex(
      row => String(row[0] || "").trim() === mailboxId
    );

    if (foundIndex === -1) {
      throw apiError_("NOT_FOUND", "Không tìm thấy hòm thư cần cập nhật.");
    }

    const rowNumber = foundIndex + 2;

    sheet.getRange(rowNumber, indexes.Name + 1)
      .setValue(safeSheetText(name));

    sheet.getRange(rowNumber, indexes.Description + 1)
      .setValue(safeSheetText(description));

    sheet.getRange(rowNumber, indexes.Location + 1)
      .setValue(safeSheetText(location));

    sheet.getRange(rowNumber, indexes.Status + 1)
      .setValue(status);

    return {
      success: true,
      message: "Cập nhật hòm thư thành công.",
      mailbox: {
        mailboxId: mailboxId,
        name: name,
        description: description,
        location: location,
        status: status
      }
    };

  } finally {
    lock.releaseLock();
  }
}

/**
 * Tạo góp ý ẩn danh và lưu vào Google Sheets.
 *
 * Input:
 * {
 *   mailboxId: "BOX01",
 *   content: "Nội dung góp ý"
 * }
 */


function createFeedback(input) {
  // 1. Kiểm tra dữ liệu đầu vào
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw apiError_("INVALID_INPUT", "Dữ liệu gửi lên không hợp lệ.");
  }

  const mailboxId = String(input.mailboxId || "").trim();
  const content = String(input.content || "").trim();

  if (!mailboxId) {
    throw apiError_("INVALID_INPUT", "Thiếu mã hộp thư.");
  }

  if (!content) {
    throw apiError_("INVALID_INPUT", "Vui lòng nhập nội dung góp ý.");
  }

  if (content.length > 5000) {
    throw apiError_("INVALID_INPUT", "Nội dung góp ý không được vượt quá 5000 ký tự.");
  }

  // 2. Kiểm tra hộp thư
  const mailboxResult = getMailboxById(mailboxId);

  if (!mailboxResult || !mailboxResult.success || !mailboxResult.mailbox) {
    throw apiError_("NOT_FOUND", "Hộp thư không tồn tại.");
  }

  if (
    String(mailboxResult.mailbox.status || "")
      .trim()
      .toUpperCase() !== "ACTIVE"
  ) {
    throw apiError_("CONFLICT", "Hộp thư hiện không tiếp nhận góp ý.");
  }

  // 3. Kiểm tra Sheet và cấu trúc cột
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();

  const sheet = spreadsheet.getSheetByName(
    CONFIG.SHEETS.FEEDBACKS
  );

  if (!sheet) {
    throw new Error("Không tìm thấy Sheet Feedbacks.");
  }

  const lastColumn = sheet.getLastColumn();

  if (lastColumn < 1) {
    throw new Error("Sheet Feedbacks chưa có tiêu đề cột.");
  }

  const headers = sheet
    .getRange(1, 1, 1, lastColumn)
    .getValues()[0]
    .map(header => String(header).trim());

  const requiredHeaders = [
    "FeedbackID",
    "MailboxID",
    "Content",
    "Status",
    "IsPublic",
    "CreatedAt",
    "UpdatedAt",
    "RespondedAt"
  ];

  const missingHeaders = requiredHeaders.filter(
    header => !headers.includes(header)
  );

  if (missingHeaders.length > 0) {
    throw new Error(
      "Thiếu cột trong Feedbacks: " + missingHeaders.join(", ")
    );
  }

  const feedbackIdIndex = headers.indexOf("FeedbackID");
  const mailboxIdIndex = headers.indexOf("MailboxID");

  // 4. Cấp số thứ tự và ghi dữ liệu trong cùng một khóa
  const lock = LockService.getScriptLock();

  let feedbackId;
  let now;

  try {
    lock.waitLock(10000);

    // Lấy số thứ tự đã lưu trước đó của hộp thư
    const properties = PropertiesService.getScriptProperties();

    const sequenceKey =
      "FEEDBACK_SEQUENCE_" + encodeURIComponent(mailboxId);

    const storedSequence = Number(
      properties.getProperty(sequenceKey) || 0
    );

    // Kiểm tra mã đã tồn tại trong Sheet
    let maxExistingSequence = 0;

    const lastRow = sheet.getLastRow();

    if (lastRow >= 2) {
      const existingFeedbackIds = sheet
        .getRange(2, feedbackIdIndex + 1, lastRow - 1, 1)
        .getValues();

      const existingMailboxIds = sheet
        .getRange(2, mailboxIdIndex + 1, lastRow - 1, 1)
        .getValues();

      const prefix = "SD330-" + mailboxId + "-";

      for (let i = 0; i < existingFeedbackIds.length; i++) {
        const existingMailboxId = String(
          existingMailboxIds[i][0] || ""
        ).trim();

        const existingFeedbackId = String(
          existingFeedbackIds[i][0] || ""
        ).trim();

        if (
          existingMailboxId === mailboxId &&
          existingFeedbackId.startsWith(prefix)
        ) {
          const suffix = existingFeedbackId.substring(prefix.length);

          if (/^\d+$/.test(suffix)) {
            const sequence = Number(suffix);

            if (
              Number.isSafeInteger(sequence) &&
              sequence > maxExistingSequence
            ) {
              maxExistingSequence = sequence;
            }
          }
        }
      }
    }

    // Chọn số lớn hơn giữa Properties và dữ liệu thực tế
    const currentSequence = Math.max(
      Number.isSafeInteger(storedSequence) ? storedSequence : 0,
      maxExistingSequence
    );

    const nextSequence = currentSequence + 1;

    if (!Number.isSafeInteger(nextSequence)) {
      throw new Error("Số thứ tự ý kiến đã vượt giới hạn.");
    }

    // Tạo mã theo quy tắc SD330-[MailboxID]-[Sequence]
    feedbackId =
      "SD330-" +
      mailboxId +
      "-" +
      String(nextSequence).padStart(6, "0");

    now = new Date();

    // 5. Chuẩn bị dữ liệu ghi vào Sheet
    const rowData = {
      FeedbackID: feedbackId,
      MailboxID: mailboxId,
      Content: safeSheetText(content),
      Status: "NEW",
      IsPublic: false,
      CreatedAt: now,
      UpdatedAt: now,
      RespondedAt: ""
    };

    const row = headers.map(header =>
      Object.prototype.hasOwnProperty.call(rowData, header)
        ? rowData[header]
        : ""
    );

    const newRow = sheet.getLastRow() + 1;

    sheet
      .getRange(newRow, 1, 1, row.length)
      .setValues([row]);

    // 6. Định dạng các cột thời gian
    ["CreatedAt", "UpdatedAt", "RespondedAt"].forEach(name => {
      const index = headers.indexOf(name);

      if (index !== -1) {
        sheet
          .getRange(newRow, index + 1)
          .setNumberFormat("dd/MM/yyyy HH:mm:ss");
      }
    });

    // 7. Cập nhật bộ đếm sau khi ghi dữ liệu thành công
    properties.setProperty(
      sequenceKey,
      String(nextSequence)
    );

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }

  // 8. Trả kết quả
  return {
    success: true,
    message: "Gửi góp ý thành công.",
    feedbackId: feedbackId,
    status: "NEW",
    createdAt: now.toISOString()
  };
}



/**
 * Quản trị viên gửi phản hồi cho một góp ý.
 *
 * Input:
 * {
 *   feedbackId: "...",
 *   adminId: "...",
 *   content: "Nội dung phản hồi"
 * }
 */

function addResponse(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      message: "Dữ liệu phản hồi không hợp lệ."
    };
  }

  const feedbackId = String(input.feedbackId || "").trim();
  const actorUserId = String(input.actorUserId || "").trim();
  const content = String(input.content || "").trim();

  if (!feedbackId || feedbackId.length > 100) {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      message: "Mã góp ý không hợp lệ."
    };
  }

  if (!actorUserId || actorUserId.length > 100) {
    return {
      success: false,
      errorCode: "UNAUTHORIZED",
      message: "Thiếu thông tin người thực hiện."
    };
  }

  if (!content) {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      message: "Vui lòng nhập nội dung phản hồi."
    };
  }

  if (content.length > 5000) {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      message: "Nội dung phản hồi không được vượt quá 5000 ký tự."
    };
  }

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();

    const feedbackSheet = spreadsheet.getSheetByName(
      CONFIG.SHEETS.FEEDBACKS
    );

    const responseSheet = spreadsheet.getSheetByName(
      CONFIG.SHEETS.RESPONSES
    );

    const userSheet = spreadsheet.getSheetByName(
      CONFIG.SHEETS.USERS
    );

    if (!feedbackSheet || !responseSheet || !userSheet) {
      throw new Error("Không tìm thấy Sheet cần thiết.");
    }

    // 1. Xác thực người thực hiện từ Sheet Users.
    const userData = userSheet.getDataRange().getValues();

    if (userData.length < 2) {
      return {
        success: false,
        errorCode: "FORBIDDEN",
        message: "Tài khoản không có quyền thực hiện."
      };
    }

    const userHeaders = userData[0].map(value =>
      String(value).trim()
    );

    const userIdIndex = userHeaders.indexOf("UserID");
    const roleIndex = userHeaders.indexOf("Role");
    const statusIndex = userHeaders.indexOf("Status");

    if (
      userIdIndex === -1 ||
      roleIndex === -1 ||
      statusIndex === -1
    ) {
      throw new Error("Thiếu cột bắt buộc trong Users.");
    }

    const actor = userData.slice(1).find(row =>
      String(row[userIdIndex] || "").trim() === actorUserId
    );

    const actorRole = actor
      ? String(actor[roleIndex] || "").trim().toUpperCase()
      : "";

    const actorStatus = actor
      ? String(actor[statusIndex] || "").trim().toUpperCase()
      : "";

    if (
      !actor ||
      actorStatus !== "ACTIVE" ||
      !["ADMIN", "STAFF"].includes(actorRole)
    ) {
      return {
        success: false,
        errorCode: "FORBIDDEN",
        message: "Tài khoản không hoạt động hoặc không có quyền phản hồi."
      };
    }

    // 2. Đọc cấu trúc Feedbacks.
    const feedbackLastColumn = feedbackSheet.getLastColumn();

    if (feedbackSheet.getLastRow() < 2 || feedbackLastColumn < 1) {
      return {
        success: false,
        errorCode: "NOT_FOUND",
        message: "Không tìm thấy góp ý."
      };
    }

    const feedbackHeaders = feedbackSheet
      .getRange(1, 1, 1, feedbackLastColumn)
      .getValues()[0]
      .map(value => String(value).trim());

    const feedbackData = feedbackSheet.getDataRange().getValues();

    const feedbackIdIndex = feedbackHeaders.indexOf("FeedbackID");
    const updatedAtIndex = feedbackHeaders.indexOf("UpdatedAt");
    const respondedAtIndex = feedbackHeaders.indexOf("RespondedAt");

    if (
      feedbackIdIndex === -1 ||
      updatedAtIndex === -1 ||
      respondedAtIndex === -1
    ) {
      throw new Error("Thiếu cột bắt buộc trong Feedbacks.");
    }

    // 3. Tìm góp ý.
    const feedbackRowIndex = feedbackData.findIndex(
      (row, index) =>
        index > 0 &&
        String(row[feedbackIdIndex] || "").trim() === feedbackId
    );

    if (feedbackRowIndex === -1) {
      return {
        success: false,
        errorCode: "NOT_FOUND",
        message: "Không tìm thấy góp ý."
      };
    }

    const now = new Date();

    // 4. Kiểm tra cấu trúc Responses.
    const responseLastColumn = responseSheet.getLastColumn();

    if (responseLastColumn < 1) {
      throw new Error("Sheet Responses chưa có tiêu đề cột.");
    }

    const responseHeaders = responseSheet
      .getRange(1, 1, 1, responseLastColumn)
      .getValues()[0]
      .map(value => String(value).trim());

    const requiredHeaders = [
      "ResponseID",
      "FeedbackID",
      "AdminID",
      "Content",
      "CreatedAt"
    ];

    const missingHeaders = requiredHeaders.filter(
      header => !responseHeaders.includes(header)
    );

    if (missingHeaders.length > 0) {
      throw new Error(
        "Thiếu cột trong Responses: " + missingHeaders.join(", ")
      );
    }

    // 5. Tạo bản ghi phản hồi.
    const responseData = {
      ResponseID: Utilities.getUuid(),
      FeedbackID: feedbackId,

      // Không sử dụng input.adminId.
      // AdminID lấy từ tài khoản đã xác thực.
      AdminID: actorUserId,

      Content: safeSheetText(content),
      CreatedAt: now
    };

    const responseRow = responseHeaders.map(header =>
      Object.prototype.hasOwnProperty.call(responseData, header)
        ? responseData[header]
        : ""
    );

    const newResponseRow = responseSheet.getLastRow() + 1;

    responseSheet
      .getRange(newResponseRow, 1, 1, responseRow.length)
      .setValues([responseRow]);

    const responseDateIndex = responseHeaders.indexOf("CreatedAt");

    responseSheet
      .getRange(newResponseRow, responseDateIndex + 1)
      .setNumberFormat("dd/MM/yyyy HH:mm:ss");

    // 6. Cập nhật thời gian phản hồi và cập nhật góp ý.
    const feedbackRowNumber = feedbackRowIndex + 1;

    feedbackSheet
      .getRange(feedbackRowNumber, updatedAtIndex + 1)
      .setValue(now)
      .setNumberFormat("dd/MM/yyyy HH:mm:ss");

    feedbackSheet
      .getRange(feedbackRowNumber, respondedAtIndex + 1)
      .setValue(now)
      .setNumberFormat("dd/MM/yyyy HH:mm:ss");

    return {
      success: true,
      message: "Gửi phản hồi thành công.",
      responseId: responseData.ResponseID,
      feedbackId: feedbackId,
      createdAt: now.toISOString(),
      respondedAt: now.toISOString()
    };

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


/**
 * Chuyển giá trị ngày giờ từ Google Sheets thành ISO 8601.
 */
function toISOStringOrNull(value) {
  if (!value) return null;

  const date = value instanceof Date
    ? value
    : new Date(value);

  if (isNaN(date.getTime())) {
    return null;
  }

  return date.toISOString();
}

/**
 * Tra cứu góp ý bằng mã tra cứu bí mật.
 *
 * Input:
 * trackingCode: mã tra cứu gốc người gửi nhận được.
 */

function getFeedbackById(feedbackId) {
  // 1. Kiểm tra FeedbackID
  const code = String(feedbackId || "").trim().toUpperCase();

  if (!code) {
    throw apiError_("INVALID_INPUT", "Vui lòng nhập FeedbackID.");
  }

  if (code.length > 200) {
    throw apiError_("INVALID_INPUT", "FeedbackID không hợp lệ.");
  }

  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();

  const feedbackSheet = spreadsheet.getSheetByName(
    CONFIG.SHEETS.FEEDBACKS
  );

  const responseSheet = spreadsheet.getSheetByName(
    CONFIG.SHEETS.RESPONSES
  );

  if (!feedbackSheet || !responseSheet) {
    throw new Error("Không tìm thấy Sheet cần thiết.");
  }

  // 2. Đọc dữ liệu Feedbacks
  const feedbackData = feedbackSheet.getDataRange().getValues();

  if (feedbackData.length < 2) {
    return {
      success: false,
      errorCode: "NOT_FOUND",
      message: "Không tìm thấy góp ý với mã tra cứu này."
    };
  }

  const feedbackHeaders = feedbackData[0].map(
    value => String(value).trim()
  );

  // Không còn yêu cầu cột TrackingCodeHash
  const feedbackRequired = [
    "FeedbackID",
    "MailboxID",
    "Content",
    "Status",
    "IsPublic",
    "CreatedAt",
    "UpdatedAt",
    "RespondedAt"
  ];

  const missingFeedbackHeaders = feedbackRequired.filter(
    header => !feedbackHeaders.includes(header)
  );

  if (missingFeedbackHeaders.length > 0) {
    throw new Error(
      "Thiếu cột trong Feedbacks: " +
      missingFeedbackHeaders.join(", ")
    );
  }

  const feedbackIndex = {};

  feedbackHeaders.forEach((header, index) => {
    feedbackIndex[header] = index;
  });

  // 3. Tìm trực tiếp theo FeedbackID
  const feedbackRow = feedbackData.slice(1).find(row =>
    String(row[feedbackIndex.FeedbackID] || "")
      .trim()
      .toUpperCase() === code
  );

  if (!feedbackRow) {
    return {
      success: false,
      errorCode: "NOT_FOUND",
      message: "Không tìm thấy góp ý với mã tra cứu này."
    };
  }

  const foundFeedbackId = String(
    feedbackRow[feedbackIndex.FeedbackID]
  ).trim();

  // Góp ý chưa công khai: chỉ trả tiến độ xử lý,
  // không trả nội dung góp ý và phản hồi.
  if (!isFeedbackPublic_(
    feedbackRow[feedbackIndex.Status],
    feedbackRow[feedbackIndex.IsPublic]
  )) {
    return {
      success: true,
      feedback: {
        feedbackId: foundFeedbackId,
        mailboxId: String(
          feedbackRow[feedbackIndex.MailboxID] || ""
        ),
        isPublic: false,
        content: "",
        status: String(
          feedbackRow[feedbackIndex.Status] || ""
        ),
        createdAt: toISOStringOrNull(
          feedbackRow[feedbackIndex.CreatedAt]
        ),
        updatedAt: toISOStringOrNull(
          feedbackRow[feedbackIndex.UpdatedAt]
        ),
        respondedAt: null,
        responses: []
      }
    };
  }

  // 4. Đọc phản hồi tương ứng
  const responseData = responseSheet.getDataRange().getValues();

  const responses = [];

  if (responseData.length >= 2) {
    const responseHeaders = responseData[0].map(
      value => String(value).trim()
    );

    const responseRequired = [
      "ResponseID",
      "FeedbackID",
      "Content",
      "CreatedAt"
    ];

    const missingResponseHeaders = responseRequired.filter(
      header => !responseHeaders.includes(header)
    );

    if (missingResponseHeaders.length > 0) {
      throw new Error(
        "Thiếu cột trong Responses: " +
        missingResponseHeaders.join(", ")
      );
    }

    const responseIndex = {};

    responseHeaders.forEach((header, index) => {
      responseIndex[header] = index;
    });

    responseData.slice(1).forEach(row => {
      if (
        String(row[responseIndex.FeedbackID] || "").trim() ===
        foundFeedbackId
      ) {
        responses.push({
          responseId: String(
            row[responseIndex.ResponseID] || ""
          ),
          content: String(
            row[responseIndex.Content] || ""
          ),
          createdAt: toISOStringOrNull(
            row[responseIndex.CreatedAt]
          )
        });
      }
    });
  }

  // 5. Sắp xếp phản hồi từ cũ đến mới
  responses.sort((a, b) =>
    new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
  );

  // 6. Trả dữ liệu tra cứu
  return {
    success: true,
    feedback: {
      feedbackId: foundFeedbackId,
      mailboxId: String(
        feedbackRow[feedbackIndex.MailboxID] || ""
      ),
      isPublic: true,
      content: String(
        feedbackRow[feedbackIndex.Content] || ""
      ),
      status: String(
        feedbackRow[feedbackIndex.Status] || ""
      ),
      createdAt: toISOStringOrNull(
        feedbackRow[feedbackIndex.CreatedAt]
      ),
      updatedAt: toISOStringOrNull(
        feedbackRow[feedbackIndex.UpdatedAt]
      ),
      respondedAt: responses.length > 0
        ? responses[responses.length - 1].createdAt
        : null,
      responses: responses
    }
  };
}



/**
 * API endpoint: nhận request từ Next.js.
 *
 * Envelope:
 * {
 *   "timestamp": "...",
 *   "nonce": "...",
 *   "signature": "...",
 *   "payload": "{\"action\":\"listActiveMailboxes\"}"
 * }
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({
        success: false,
        message: "Empty request body."
      });
    }

    const body = e.postData.contents;

    if (body.length > 100000) {
      return jsonResponse_({
        success: false,
        message: "Request body too large."
      });
    }

    const envelope = JSON.parse(body);
    const verification = verifyApiRequest_(envelope);

    if (!verification.success) {
      return jsonResponse_({
        success: false,
        message: verification.message
      });
    }

    const payload = JSON.parse(envelope.payload);

    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error("Invalid payload.");
    }

    const result = handleApiAction_(payload);

    return jsonResponse_(result);

  } catch (error) {
    return jsonResponse_(toErrorResult_(error));
  }
}


/**
 * Xác minh timestamp, nonce và HMAC-SHA256.
 */
function verifyApiRequest_(envelope) {
  if (!envelope ||
      typeof envelope.timestamp !== "string" ||
      typeof envelope.nonce !== "string" ||
      typeof envelope.signature !== "string" ||
      typeof envelope.payload !== "string") {
    return {
      success: false,
      message: "Invalid request envelope."
    };
  }

  // Timestamp phải là Unix time tính bằng giây.
  if (!/^\d{10}$/.test(envelope.timestamp)) {
    return {
      success: false,
      message: "Invalid timestamp."
    };
  }

  const timestamp = Number(envelope.timestamp);
  const now = Math.floor(Date.now() / 1000);

  // Chỉ chấp nhận request trong khoảng 5 phút.
  if (Math.abs(now - timestamp) > 300) {
    return {
      success: false,
      message: "Request expired."
    };
  }

  // Nonce là chuỗi hex ngẫu nhiên, tối thiểu 32 ký tự.
  if (!/^[a-f0-9]{32,128}$/i.test(envelope.nonce)) {
    return {
      success: false,
      message: "Invalid nonce."
    };
  }

  if (!/^[a-f0-9]{64}$/i.test(envelope.signature)) {
    return {
      success: false,
      message: "Invalid signature format."
    };
  }

  const secret = PropertiesService
    .getScriptProperties()
    .getProperty("API_SHARED_SECRET");

  if (!secret) {
    console.error("API_SHARED_SECRET is not configured.");

    return {
      success: false,
      message: "Server configuration error."
    };
  }

  // Phải giống tuyệt đối với cách Next.js tạo chữ ký.
  const message = [
    envelope.timestamp,
    envelope.nonce,
    envelope.payload
  ].join("\n");

  const expectedSignature = hmacSha256Hex_(message, secret);

  if (!constantTimeEquals_(
    expectedSignature,
    envelope.signature.toLowerCase()
  )) {
    return {
      success: false,
      message: "Invalid signature."
    };
  }

  // Kiểm tra và ghi nonce trong cùng một khóa khóa.
  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    const cache = CacheService.getScriptCache();
    const nonceKey = "api_nonce_" + envelope.nonce;

    if (cache.get(nonceKey)) {
      return {
        success: false,
        message: "Request already used."
      };
    }

    // Giữ nonce 10 phút để ngăn request bị phát lại.
    cache.put(nonceKey, "1", 600);

  } finally {
    lock.releaseLock();
  }

  return { success: true };
}


/**
 * Tạo HMAC-SHA256 và chuyển kết quả sang chuỗi hex.
 */
function hmacSha256Hex_(message, secret) {
  const signatureBytes = Utilities.computeHmacSha256Signature(
    message,
    secret,
    Utilities.Charset.UTF_8
  );

  return signatureBytes.map(function(byte) {
    return ("0" + ((byte + 256) % 256).toString(16)).slice(-2);
  }).join("");
}

/**
 * Giới hạn số lần tra cứu FeedbackID theo IP.
 * Tối đa 10 lượt trong mỗi cửa sổ 10 phút.
 */
function consumeFeedbackLookupRateLimit(input) {
  if (!input || typeof input !== "object") {
    throw new Error("Dữ liệu rate limit không hợp lệ.");
  }

  const clientKey = String(input.clientKey || "").trim();

  if (!/^[a-f0-9]{64}$/i.test(clientKey)) {
    throw new Error("Client key không hợp lệ.");
  }

  const LIMIT = 10;
  const WINDOW_MS = 10 * 60 * 1000;

  const now = Date.now();
  const windowStart = Math.floor(now / WINDOW_MS) * WINDOW_MS;
  const windowEnd = windowStart + WINDOW_MS;

  const remainingSeconds = Math.max(
    1,
    Math.ceil((windowEnd - now) / 1000)
  );

  const cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock();

  const cacheKey =
    "feedback_lookup_rate_" + windowStart + "_" + clientKey;

  if (!lock.tryLock(5000)) {
    throw new Error("Không thể kiểm tra giới hạn tra cứu.");
  }

  try {
    const currentCount = Number(cache.get(cacheKey) || 0);

    if (currentCount >= LIMIT) {
      return {
        success: true,
        allowed: false,
        retryAfterSeconds: remainingSeconds
      };
    }

    const nextCount = currentCount + 1;

    cache.put(
      cacheKey,
      String(nextCount),
      remainingSeconds + 5
    );

    return {
      success: true,
      allowed: true,
      remaining: LIMIT - nextCount
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * So sánh hai chuỗi mà không dừng ngay ở ký tự khác nhau đầu tiên.
 */
function constantTimeEquals_(a, b) {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }

  if (a.length !== b.length) {
    return false;
  }

  let difference = 0;

  for (let i = 0; i < a.length; i++) {
    difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }

  return difference === 0;
}

/**
 * Giới hạn số lần gửi góp ý theo IP.
 * Tối đa 5 lần trong một cửa sổ 10 phút.
 *
 * clientKey là SHA-256 của IP, được tạo ở Next.js.
 */
function consumeFeedbackRateLimit(input) {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    typeof input.clientKey !== "string" ||
    !/^[a-f0-9]{64}$/i.test(input.clientKey)
  ) {
    throw new Error("Invalid feedback rate limit input.");
  }

  const LIMIT = 5;
  const WINDOW_MS = 10 * 60 * 1000;

  const now = Date.now();
  const windowStart = Math.floor(now / WINDOW_MS) * WINDOW_MS;
  const secondsRemaining = Math.max(
    1,
    Math.ceil((windowStart + WINDOW_MS - now) / 1000)
  );

  const cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock();

  const cacheKey =
    "feedback_rate_" +
    windowStart +
    "_" +
    input.clientKey.toLowerCase();

  let locked = false;

  try {
    lock.waitLock(10000);
    locked = true;

    const currentCount = Number(cache.get(cacheKey) || 0);

    if (currentCount >= LIMIT) {
      return {
        success: true,
        allowed: false,
        retryAfterSeconds: secondsRemaining
      };
    }

    cache.put(
      cacheKey,
      String(currentCount + 1),
      secondsRemaining + 5
    );

    return {
      success: true,
      allowed: true,
      remaining: LIMIT - currentCount - 1
    };
  } finally {
    if (locked) {
      lock.releaseLock();
    }
  }
}

/**
 * Điều phối các thao tác API được cho phép.
 */
function handleApiAction_(payload) {
  const action = payload.action;
  const data = payload.data || {};

  switch (action) {
    case "ping":
      return {
        success: true,
        message: "API connection successful.",
        version: CONFIG.VERSION
      };

    case "listActiveMailboxes":
      return listActiveMailboxes();

    case "getMailboxById":
      return getMailboxById(data.mailboxId);

    case "listAdminMailboxes":
      return listAdminMailboxes(data);

    case "createMailbox":
      return createMailbox(data);

    case "updateMailbox":
      return updateMailbox(data);

    case "createFeedback":
      return createFeedback(data);

    case "getFeedbackById":
      return getFeedbackById(data.feedbackId);

    case "addResponse":
      return addResponse(data);

    case "listPublicResolvedFeedbacks":
      return getPublicResolvedFeedbacks(data);

    case "getUserAuthRecord":
      return getUserAuthRecord(data);

    case "listAdminFeedbacks":
      return listAdminFeedbacks(data);

    case "getAdminFeedbackDetail":
      return getAdminFeedbackDetail(data);

    case "listUsers":
      return listUsers(data);

    case "createStaff":
      return createStaff(data);

    case "resetUserPassword":
      return resetUserPassword(data);

    case "updateUserStatus":
      return updateUserStatus(data);

    case "updateFeedbackStatus":
      return updateFeedbackStatus(data);

    case "updateFeedbackVisibility":
      return updateFeedbackVisibility(data);
    
    case "getUserSessionStatus":
      return getUserSessionStatus(data);

    case "checkLoginRateLimit":
      return checkLoginRateLimit(data);

    case "recordLoginFailure":
      return recordLoginFailure(data);

    case "clearLoginFailures":
      return clearLoginFailures(data);

    case "consumeFeedbackRateLimit":
      return consumeFeedbackRateLimit(data);

    case "consumeFeedbackLookupRateLimit":
      return consumeFeedbackLookupRateLimit(data);

    default:
      return {
        success: false,
        message: "Unsupported action."
      };
  }
}


/**
 * Chuẩn hóa phản hồi JSON.
 */
function jsonResponse_(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}


function updateFeedbackStatus(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      message: "Dữ liệu cập nhật không hợp lệ."
    };
  }

  const feedbackId = String(input.feedbackId || "").trim();
  const actorUserId = String(input.actorUserId || "").trim();
  const newStatus = String(input.newStatus || "")
    .trim()
    .toUpperCase();
  const note = String(input.note || "").trim();

  const allowedStatuses = [
    "NEW",
    "IN_PROGRESS",
    "RESOLVED",
    "REJECTED"
  ];

  if (!feedbackId || feedbackId.length > 100) {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      message: "Mã góp ý không hợp lệ."
    };
  }

  if (!actorUserId) {
    return {
      success: false,
      errorCode: "UNAUTHORIZED",
      message: "Thiếu thông tin người thực hiện."
    };
  }

  if (!allowedStatuses.includes(newStatus)) {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      message: "Trạng thái góp ý không hợp lệ."
    };
  }

  if (note.length > 1000) {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      message: "Ghi chú không được vượt quá 1000 ký tự."
    };
  }

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    // 1. Xác thực người thực hiện.
    let actor;

    try {
      actor = requireActiveFeedbackOperator_(actorUserId);
    } catch (error) {
      return {
        success: false,
        errorCode: "FORBIDDEN",
        message: "Tài khoản không hoạt động hoặc không có quyền cập nhật trạng thái."
      };
    }

    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();

    const feedbackSheet = spreadsheet.getSheetByName(
      CONFIG.SHEETS.FEEDBACKS
    );

    const historySheet = spreadsheet.getSheetByName(
      CONFIG.SHEETS.STATUS_HISTORY
    );

    if (!feedbackSheet || !historySheet) {
      throw new Error("Không tìm thấy Sheet cần thiết.");
    }

    // 2. Kiểm tra cấu trúc Feedbacks.
    const feedbackLastColumn = feedbackSheet.getLastColumn();

    if (
      feedbackLastColumn < 1 ||
      feedbackSheet.getLastRow() < 2
    ) {
      return {
        success: false,
        errorCode: "NOT_FOUND",
        message: "Không tìm thấy góp ý."
      };
    }

    const feedbackHeaders = feedbackSheet
      .getRange(1, 1, 1, feedbackLastColumn)
      .getValues()[0]
      .map(value => String(value).trim());

    const feedbackData = feedbackSheet.getDataRange().getValues();

    const feedbackIndexes = {
      FeedbackID: feedbackHeaders.indexOf("FeedbackID"),
      Status: feedbackHeaders.indexOf("Status"),
      UpdatedAt: feedbackHeaders.indexOf("UpdatedAt")
    };

    if (
      feedbackIndexes.FeedbackID === -1 ||
      feedbackIndexes.Status === -1 ||
      feedbackIndexes.UpdatedAt === -1
    ) {
      throw new Error("Thiếu cột bắt buộc trong Feedbacks.");
    }

    // 3. Tìm góp ý.
    const feedbackRowIndex = feedbackData.findIndex(
      (row, index) =>
        index > 0 &&
        String(row[feedbackIndexes.FeedbackID] || "").trim() === feedbackId
    );

    if (feedbackRowIndex === -1) {
      return {
        success: false,
        errorCode: "NOT_FOUND",
        message: "Không tìm thấy góp ý."
      };
    }

    const feedbackRow = feedbackData[feedbackRowIndex];

    const oldStatus = String(
      feedbackRow[feedbackIndexes.Status] || ""
    ).trim().toUpperCase();

    if (!allowedStatuses.includes(oldStatus)) {
      throw new Error("Trạng thái hiện tại của góp ý không hợp lệ.");
    }

    // 4. Không ghi lịch sử nếu trạng thái không thay đổi.
    if (oldStatus === newStatus) {
      return {
        success: true,
        message: "Góp ý đang ở trạng thái này.",
        feedbackId: feedbackId,
        oldStatus: oldStatus,
        newStatus: newStatus,
        historyId: null,
        updatedAt: feedbackRow[feedbackIndexes.UpdatedAt]
          ? new Date(feedbackRow[feedbackIndexes.UpdatedAt]).toISOString()
          : null,
        changed: false
      };
    }

    // 5. Kiểm tra cấu trúc StatusHistory.
    const historyLastColumn = historySheet.getLastColumn();

    if (historyLastColumn < 1) {
      throw new Error("Sheet StatusHistory chưa có tiêu đề.");
    }

    const historyHeaders = historySheet
      .getRange(1, 1, 1, historyLastColumn)
      .getValues()[0]
      .map(value => String(value).trim());

    const requiredHistoryHeaders = [
      "HistoryID",
      "FeedbackID",
      "OldStatus",
      "NewStatus",
      "ChangedBy",
      "Note",
      "CreatedAt"
    ];

    const missingHeaders = requiredHistoryHeaders.filter(
      header => !historyHeaders.includes(header)
    );

    if (missingHeaders.length > 0) {
      throw new Error(
        "Thiếu cột trong StatusHistory: " +
        missingHeaders.join(", ")
      );
    }

    const now = new Date();

    // 6. Ghi lịch sử thay đổi.
    const historyData = {
      HistoryID: Utilities.getUuid(),
      FeedbackID: feedbackId,
      OldStatus: oldStatus,
      NewStatus: newStatus,
      ChangedBy: actor.userId,
      Note: safeSheetText(note),
      CreatedAt: now
    };

    const historyRow = historyHeaders.map(header =>
      Object.prototype.hasOwnProperty.call(historyData, header)
        ? historyData[header]
        : ""
    );

    const newHistoryRow = historySheet.getLastRow() + 1;

    historySheet
      .getRange(newHistoryRow, 1, 1, historyRow.length)
      .setValues([historyRow]);

    const historyDateIndex = historyHeaders.indexOf("CreatedAt");

    historySheet
      .getRange(newHistoryRow, historyDateIndex + 1)
      .setNumberFormat("dd/MM/yyyy HH:mm:ss");

    // 7. Cập nhật trạng thái góp ý.
    const feedbackRowNumber = feedbackRowIndex + 1;

    feedbackSheet
      .getRange(
        feedbackRowNumber,
        feedbackIndexes.Status + 1
      )
      .setValue(newStatus);

    feedbackSheet
      .getRange(
        feedbackRowNumber,
        feedbackIndexes.UpdatedAt + 1
      )
      .setValue(now)
      .setNumberFormat("dd/MM/yyyy HH:mm:ss");

    invalidatePublicFeedbackCache_();

    return {
      success: true,
      message: "Cập nhật trạng thái thành công.",
      feedbackId: feedbackId,
      oldStatus: oldStatus,
      newStatus: newStatus,
      historyId: historyData.HistoryID,
      updatedAt: now.toISOString(),
      changed: true
    };

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


function getPublicResolvedFeedbacksUncached_(input) {
  input = input || {};

  const page = Math.max(1, Number(input.page) || 1);
  const pageSize = Math.min(
    50,
    Math.max(1, Number(input.pageSize) || 9)
  );

  const mailboxFilter = String(input.mailboxId || "").trim();
  const keyword = String(input.keyword || "").trim().toLowerCase();

  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();

  const feedbackSheet = spreadsheet.getSheetByName(
    CONFIG.SHEETS.FEEDBACKS
  );
  const mailboxSheet = spreadsheet.getSheetByName(
    CONFIG.SHEETS.MAILBOXES
  );
  const responseSheet = spreadsheet.getSheetByName(
    CONFIG.SHEETS.RESPONSES
  );
  const historySheet = spreadsheet.getSheetByName(
    CONFIG.SHEETS.STATUS_HISTORY
  );

  if (!feedbackSheet || !mailboxSheet || !responseSheet || !historySheet) {
    throw new Error("Không tìm thấy đầy đủ các Sheet cần thiết.");
  }

  // Đọc dữ liệu theo tên cột, không phụ thuộc thứ tự cột.
  function readSheet(sheet) {
    const lastRow = sheet.getLastRow();
    const lastColumn = sheet.getLastColumn();

    if (lastRow < 2 || lastColumn < 1) {
      return [];
    }

    const values = sheet
      .getRange(1, 1, lastRow, lastColumn)
      .getValues();

    const headers = values[0].map(
      value => String(value).trim()
    );

    return values.slice(1).map(row => {
      const item = {};

      headers.forEach((header, index) => {
        item[header] = row[index];
      });

      return item;
    });
  }

  function dateValue(value) {
    if (!value) return null;

    const date = value instanceof Date
      ? value
      : new Date(value);

    return isNaN(date.getTime()) ? null : date;
  }

  function isoDate(value) {
    const date = dateValue(value);
    return date ? date.toISOString() : null;
  }

  const feedbacks = readSheet(feedbackSheet);
  const mailboxes = readSheet(mailboxSheet);
  const responses = readSheet(responseSheet);
  const histories = readSheet(historySheet);

  // Ánh xạ tên hòm thư.
  const mailboxMap = {};

  mailboxes.forEach(mailbox => {
    mailboxMap[String(mailbox.MailboxID || "").trim()] = {
      name: String(mailbox.Name || ""),
      location: String(mailbox.Location || "")
    };
  });

  const responseMap = {};

  responses.forEach(response => {
    const feedbackId = String(response.FeedbackID || "").trim();

    if (!feedbackId) return;

    if (!responseMap[feedbackId]) {
      responseMap[feedbackId] = [];
    }

    responseMap[feedbackId].push({
      responseId: String(response.ResponseID || ""),
      content: String(response.Content || ""),
      createdAt: isoDate(response.CreatedAt)
    });
  });

  Object.keys(responseMap).forEach(feedbackId => {
    responseMap[feedbackId].sort((a, b) => {
      return new Date(a.createdAt || 0).getTime() -
        new Date(b.createdAt || 0).getTime();
    });
  });

  // Lấy thời điểm chuyển sang RESOLVED gần nhất.
  const resolvedDateMap = {};

  histories.forEach(history => {
    const feedbackId = String(history.FeedbackID || "").trim();
    const newStatus = String(history.NewStatus || "")
      .trim()
      .toUpperCase();

    if (!feedbackId || newStatus !== "RESOLVED") return;

    const createdAt = dateValue(history.CreatedAt);
    const existing = resolvedDateMap[feedbackId];

    if (
      !existing ||
      (createdAt && (!existing || createdAt > existing))
    ) {
      resolvedDateMap[feedbackId] = createdAt;
    }
  });

  // Chỉ lấy ý kiến đã giải quyết và được phép công khai.
  const publicFeedbacks = feedbacks.filter(feedback => {
    return isFeedbackPublic_(feedback.Status, feedback.IsPublic);
  });

  // Thống kê tổng thể, không phụ thuộc bộ lọc.
  const stats = {
    resolvedPublicCount: publicFeedbacks.length,
    mailboxCount: new Set(
      publicFeedbacks.map(item =>
        String(item.MailboxID || "").trim()
      )
    ).size
  };

  // Lọc dữ liệu.
  const filtered = publicFeedbacks.filter(feedback => {
    const currentMailboxId = String(
      feedback.MailboxID || ""
    ).trim();

    if (
      mailboxFilter &&
      currentMailboxId !== mailboxFilter
    ) {
      return false;
    }

    if (keyword) {
      const mailboxName = mailboxMap[currentMailboxId]?.name || "";
      const content = String(feedback.Content || "");

      const searchable = (
        mailboxName + " " + content
      ).toLowerCase();

      if (!searchable.includes(keyword)) {
        return false;
      }
    }

    return true;
  });

  // Sắp xếp mới nhất trước.
  filtered.sort((a, b) => {
    const dateA = dateValue(a.RespondedAt || a.UpdatedAt);
    const dateB = dateValue(b.RespondedAt || b.UpdatedAt);

    return (dateB ? dateB.getTime() : 0) -
      (dateA ? dateA.getTime() : 0);
  });

  const total = filtered.length;
  const totalPages = Math.ceil(total / pageSize);
  const start = (page - 1) * pageSize;

  const items = filtered
    .slice(start, start + pageSize)
    .map(feedback => {
      const feedbackId = String(feedback.FeedbackID || "").trim();
      const mailboxId = String(feedback.MailboxID || "").trim();
      const mailbox = mailboxMap[mailboxId] || {};

      // Lấy toàn bộ phản hồi của góp ý.
      const publicResponses = responseMap[feedbackId] || [];

      // Lấy phản hồi mới nhất để tương thích với code cũ.
      const latestResponse = publicResponses.length
        ? publicResponses[publicResponses.length - 1]
        : null;

      const resolvedAt =
        resolvedDateMap[feedbackId] ||
        dateValue(feedback.RespondedAt) ||
        dateValue(feedback.UpdatedAt);

      return {
        mailboxName: mailbox.name || "Hòm thư góp ý",
        location: mailbox.location || "",
        content: String(feedback.Content || ""),

        // Thời điểm gửi góp ý.
        createdAt: isoDate(feedback.CreatedAt),

        // Danh sách toàn bộ phản hồi.
        // Mỗi phản hồi đã có response.createdAt.
        responses: publicResponses,

        // Phản hồi mới nhất (giữ tương thích với code cũ).
        responseContent: latestResponse
          ? latestResponse.content
          : "",

        // Thời điểm giải quyết góp ý.
        resolvedAt: isoDate(resolvedAt)
      };
    });

  return {
    success: true,
    stats: stats,
    pagination: {
      page: page,
      pageSize: pageSize,
      total: total,
      totalPages: totalPages
    },
    items: items
  };
}


/**
 * Lấy danh sách góp ý công khai có sử dụng CacheService.
 *
 * Cache được phân biệt theo:
 * - Trang hiện tại
 * - Số bản ghi mỗi trang
 * - MailboxID
 * - Từ khóa tìm kiếm
 */
function getPublicResolvedFeedbacks(input) {
  input = input || {};

  const page = Math.max(1, Number(input.page) || 1);
  const pageSize = Math.min(
    50,
    Math.max(1, Number(input.pageSize) || 9)
  );

  const mailboxId = String(input.mailboxId || "").trim();
  const keyword = String(input.keyword || "").trim().toLowerCase();

  const cacheInput = JSON.stringify({
    version: getPublicFeedbackCacheVersion_(),
    page: page,
    pageSize: pageSize,
    mailboxId: mailboxId,
    keyword: keyword
  });

  // Tạo khóa cache ngắn bằng SHA-256.
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    cacheInput,
    Utilities.Charset.UTF_8
  );

  const hash = digest
    .map(byte => (byte & 0xff).toString(16).padStart(2, "0"))
    .join("");

  const cacheKey = "PUBLIC_FEEDBACK_V2_" + hash;
  const cache = CacheService.getScriptCache();

  // Kiểm tra cache.
  const cached = cache.get(cacheKey);

  if (cached !== null) {
    try {
      return JSON.parse(cached);
    } catch (error) {
      console.warn("Invalid public feedback cache:", error);
      cache.remove(cacheKey);
    }
  }

  // Cache không tồn tại: đọc Google Sheets.
  const result = getPublicResolvedFeedbacksUncached_({
    page: page,
    pageSize: pageSize,
    mailboxId: mailboxId,
    keyword: keyword
  });

  // Chỉ lưu kết quả thành công.
  if (result && result.success === true) {
    try {
      cache.put(
        cacheKey,
        JSON.stringify(result),
        60
      );
    } catch (error) {
      // Cache thất bại không được làm hỏng API.
      console.warn("Unable to cache public feedback:", error);
    }
  }

  return result;
}

/**
 * Chỉ dùng nội bộ qua API HMAC đã xác thực.
 * Không gọi trực tiếp từ frontend.
 */
function getUserAuthRecord(input) {
  const username = String(input.username || "")
    .trim()
    .toLowerCase();

  if (!username) {
    return {
      success: false,
      message: "Username is required."
    };
  }

  const sheet = SpreadsheetApp
    .getActiveSpreadsheet()
    .getSheetByName(CONFIG.SHEETS.USERS);

  if (!sheet) {
    throw new Error("Users sheet not found.");
  }

  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return {
      success: false,
      message: "Invalid username or password."
    };
  }

  const headers = values[0].map(value =>
    String(value).trim()
  );

  const requiredHeaders = [
    "UserID",
    "Username",
    "PasswordHash",
    "FullName",
    "Role",
    "Status"
  ];

  const indexes = {};

  for (const header of requiredHeaders) {
    indexes[header] = headers.indexOf(header);

    if (indexes[header] === -1) {
      throw new Error(
        "Missing Users header: " + header
      );
    }
  }

  const matches = values.slice(1).filter(row =>
    String(row[indexes.Username] || "")
      .trim()
      .toLowerCase() === username
  );

  // Không chấp nhận username trùng lặp.
  if (matches.length !== 1) {
    return {
      success: false,
      message: "Invalid username or password."
    };
  }

  const row = matches[0];

  return {
    success: true,
    user: {
      userId: String(row[indexes.UserID] || ""),
      username: String(row[indexes.Username] || ""),
      passwordHash: String(row[indexes.PasswordHash] || ""),
      fullName: String(row[indexes.FullName] || ""),
      role: String(row[indexes.Role] || "").toUpperCase(),
      status: String(row[indexes.Status] || "").toUpperCase(),

      sessionVersion: getUserSessionVersion_(
        String(row[indexes.UserID] || "").trim()
      )
    }
  };
}

/**
 * Lấy danh sách góp ý dành riêng cho quản trị viên.
 *
 * Hỗ trợ:
 * - Phân trang
 * - Tìm kiếm FeedbackID, nội dung, tên hòm thư
 * - Lọc theo Status
 * - Lọc theo MailboxID
 * - Thống kê theo trạng thái
 *
 * Không trả TrackingCodeHash.
 */
function listAdminFeedbacks(input) {
  input = input || {};

  const page = Math.max(1, Math.floor(Number(input.page) || 1));

  const pageSize = Math.min(
    50,
    Math.max(1, Math.floor(Number(input.pageSize) || 10))
  );

  const keyword = String(input.keyword || "")
    .trim()
    .toLowerCase();

  const statusFilter = String(input.status || "")
    .trim()
    .toUpperCase();

  const mailboxFilter = String(input.mailboxId || "").trim();

  const allowedStatuses = [
    "NEW",
    "RECEIVED",
    "IN_PROGRESS",
    "RESOLVED",
    "REJECTED"
  ];

  if (statusFilter && !allowedStatuses.includes(statusFilter)) {
    throw apiError_("INVALID_INPUT", "Trạng thái lọc không hợp lệ.");
  }

  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();

  const feedbackSheet = spreadsheet.getSheetByName(
    CONFIG.SHEETS.FEEDBACKS
  );

  const mailboxSheet = spreadsheet.getSheetByName(
    CONFIG.SHEETS.MAILBOXES
  );

  if (!feedbackSheet || !mailboxSheet) {
    throw new Error("Không tìm thấy Sheet cần thiết.");
  }

  function readSheet(sheet) {
    const lastRow = sheet.getLastRow();
    const lastColumn = sheet.getLastColumn();

    if (lastRow < 2 || lastColumn < 1) {
      return [];
    }

    const values = sheet
      .getRange(1, 1, lastRow, lastColumn)
      .getValues();

    const headers = values[0].map(value => String(value).trim());

    return values.slice(1).map(row => {
      const item = {};

      headers.forEach((header, index) => {
        item[header] = row[index];
      });

      return item;
    });
  }

  function toIso(value) {
    if (!value) return null;

    const date = value instanceof Date
      ? value
      : new Date(value);

    return isNaN(date.getTime())
      ? null
      : date.toISOString();
  }

  const feedbacks = readSheet(feedbackSheet);
  const mailboxes = readSheet(mailboxSheet);

  // Kiểm tra cấu trúc Feedbacks.
  const requiredFeedbackHeaders = [
    "FeedbackID",
    "MailboxID",
    "Content",
    "Status",
    "IsPublic",
    "CreatedAt",
    "UpdatedAt",
    "RespondedAt"
  ];

  if (feedbackSheet.getLastRow() >= 1) {
    const headers = feedbackSheet
      .getRange(1, 1, 1, feedbackSheet.getLastColumn())
      .getValues()[0]
      .map(value => String(value).trim());

    const missing = requiredFeedbackHeaders.filter(
      header => !headers.includes(header)
    );

    if (missing.length > 0) {
      throw new Error(
        "Thiếu cột trong Feedbacks: " + missing.join(", ")
      );
    }
  }

  // Ánh xạ MailboxID sang tên hòm thư.
  const mailboxMap = {};

  mailboxes.forEach(mailbox => {
    const mailboxId = String(mailbox.MailboxID || "").trim();

    if (!mailboxId) return;

    mailboxMap[mailboxId] = {
      name: String(mailbox.Name || ""),
      location: String(mailbox.Location || "")
    };
  });

  // Thống kê toàn bộ góp ý, không phụ thuộc bộ lọc.
  const stats = {
    total: feedbacks.length,
    NEW: 0,
    RECEIVED: 0,
    IN_PROGRESS: 0,
    RESOLVED: 0,
    REJECTED: 0
  };

  feedbacks.forEach(feedback => {
    const status = String(feedback.Status || "")
      .trim()
      .toUpperCase();

    if (Object.prototype.hasOwnProperty.call(stats, status)) {
      stats[status]++;
    }
  });

  // Lọc dữ liệu.
  const filtered = feedbacks.filter(feedback => {
    const status = String(feedback.Status || "")
      .trim()
      .toUpperCase();

    const mailboxId = String(feedback.MailboxID || "").trim();

    if (statusFilter && status !== statusFilter) {
      return false;
    }

    if (mailboxFilter && mailboxId !== mailboxFilter) {
      return false;
    }

    if (keyword) {
      const mailboxName = mailboxMap[mailboxId]?.name || "";

      const searchable = [
        feedback.FeedbackID,
        mailboxId,
        mailboxName,
        feedback.Content
      ].join(" ").toLowerCase();

      if (!searchable.includes(keyword)) {
        return false;
      }
    }

    return true;
  });

  // Sắp xếp mới nhất trước.
  filtered.sort((a, b) => {
    const dateA = a.CreatedAt instanceof Date
      ? a.CreatedAt.getTime()
      : new Date(a.CreatedAt || 0).getTime();

    const dateB = b.CreatedAt instanceof Date
      ? b.CreatedAt.getTime()
      : new Date(b.CreatedAt || 0).getTime();

    return dateB - dateA;
  });

  const total = filtered.length;
  const totalPages = Math.ceil(total / pageSize);
  const start = (page - 1) * pageSize;

  const items = filtered
    .slice(start, start + pageSize)
    .map(feedback => {
      const mailboxId = String(feedback.MailboxID || "").trim();
      const mailbox = mailboxMap[mailboxId] || {};

      return {
        feedbackId: String(feedback.FeedbackID || ""),
        mailboxId: mailboxId,
        mailboxName: mailbox.name || "Hòm thư góp ý",
        location: mailbox.location || "",
        content: String(feedback.Content || ""),
        status: String(feedback.Status || "").toUpperCase(),
        isPublic:
          feedback.IsPublic === true ||
          String(feedback.IsPublic).toUpperCase() === "TRUE",
        createdAt: toIso(feedback.CreatedAt),
        updatedAt: toIso(feedback.UpdatedAt),
        respondedAt: toIso(feedback.RespondedAt)
      };
    });

  return {
    success: true,
    stats: stats,
    pagination: {
      page: page,
      pageSize: pageSize,
      total: total,
      totalPages: totalPages
    },
    items: items
  };
}


/**
 * Đọc cấu trúc bảng Users.
 */
function getUsersSheetInfo_() {
  const sheet = SpreadsheetApp
    .getActiveSpreadsheet()
    .getSheetByName(CONFIG.SHEETS.USERS);

  if (!sheet) {
    throw new Error("Users sheet not found.");
  }

  const lastColumn = sheet.getLastColumn();

  if (lastColumn < 1) {
    throw new Error("Users sheet has no headers.");
  }

  const headers = sheet
    .getRange(1, 1, 1, lastColumn)
    .getValues()[0]
    .map(value => String(value).trim());

  const requiredHeaders = [
    "UserID",
    "Username",
    "PasswordHash",
    "FullName",
    "Role",
    "Status",
    "CreatedAt"
  ];

  const indexes = {};

  requiredHeaders.forEach(header => {
    indexes[header] = headers.indexOf(header);

    if (indexes[header] === -1) {
      throw new Error("Missing Users header: " + header);
    }
  });

  return {
    sheet: sheet,
    headers: headers,
    indexes: indexes
  };
}


/**
 * Xác minh người thực hiện là ADMIN đang ACTIVE.
 * actorUserId phải do Next.js server lấy từ session,
 * không lấy trực tiếp từ dữ liệu trình duyệt.
 */
function requireActiveAdmin_(actorUserId) {
  const id = String(actorUserId || "").trim();

  if (!id) {
    throw apiError_("UNAUTHORIZED", "Thiếu thông tin người thực hiện. Vui lòng đăng nhập lại.");
  }

  const info = getUsersSheetInfo_();
  const values = info.sheet.getDataRange().getValues();
  const indexes = info.indexes;

  const matches = values.slice(1).filter(row =>
    String(row[indexes.UserID] || "").trim() === id
  );

  if (matches.length !== 1) {
    throw apiError_("FORBIDDEN", "Không tìm thấy tài khoản quản trị của bạn.");
  }

  const user = matches[0];

  const role = String(user[indexes.Role] || "")
    .trim()
    .toUpperCase();

  const status = String(user[indexes.Status] || "")
    .trim()
    .toUpperCase();

  if (role !== "ADMIN" || status !== "ACTIVE") {
    throw apiError_("FORBIDDEN", "Tài khoản không hoạt động hoặc không có quyền ADMIN.");
  }

  return {
    userId: id,
    username: String(user[indexes.Username] || ""),
    fullName: String(user[indexes.FullName] || "")
  };
}


function requireActiveFeedbackOperator_(actorUserId) {
  const id = String(actorUserId || "").trim();

  if (!id) {
    throw apiError_("UNAUTHORIZED", "Thiếu thông tin người thực hiện. Vui lòng đăng nhập lại.");
  }

  const info = getUsersSheetInfo_();
  const values = info.sheet.getDataRange().getValues();
  const indexes = info.indexes;

  const matches = values.slice(1).filter(row =>
    String(row[indexes.UserID] || "").trim() === id
  );

  if (matches.length !== 1) {
    throw apiError_("FORBIDDEN", "Không tìm thấy tài khoản của bạn trong hệ thống.");
  }

  const user = matches[0];

  const role = String(user[indexes.Role] || "")
    .trim()
    .toUpperCase();

  const status = String(user[indexes.Status] || "")
    .trim()
    .toUpperCase();

  if (
    status !== "ACTIVE" ||
    !["ADMIN", "STAFF"].includes(role)
  ) {
    throw apiError_("FORBIDDEN", "Tài khoản không hoạt động hoặc không có quyền thực hiện.");
  }

  return {
    userId: id,
    username: String(user[indexes.Username] || ""),
    fullName: String(user[indexes.FullName] || ""),
    role: role
  };
}


/**
 * Kiểm tra định dạng password hash scrypt.
 * Phải tương thích với security.ts của Next.js.
 */
function isValidScryptHash_(hash) {
  const value = String(hash || "");
  const parts = value.split("$");

  if (parts.length !== 6) {
    return false;
  }

  return (
    parts[0] === "scrypt" &&
    parts[1] === "16384" &&
    parts[2] === "8" &&
    parts[3] === "1" &&
    /^[A-Za-z0-9_-]{22}$/.test(parts[4]) &&
    /^[A-Za-z0-9_-]{86}$/.test(parts[5])
  );
}


/**
 * Liệt kê tài khoản.
 * Không trả PasswordHash về Next.js hoặc trình duyệt.
 */
function listUsers(input) {
  input = input || {};

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    requireActiveAdmin_(input.actorUserId);

    const info = getUsersSheetInfo_();
    const values = info.sheet.getDataRange().getValues();
    const indexes = info.indexes;

    const users = values.slice(1)
      .filter(row =>
        String(row[indexes.UserID] || "").trim() !== ""
      )
      .map(row => ({
        userId: String(row[indexes.UserID] || ""),
        username: String(row[indexes.Username] || ""),
        fullName: String(row[indexes.FullName] || ""),
        role: String(row[indexes.Role] || "").toUpperCase(),
        status: String(row[indexes.Status] || "").toUpperCase(),
        createdAt: row[indexes.CreatedAt] instanceof Date
          ? row[indexes.CreatedAt].toISOString()
          : null
      }))
      .sort((a, b) =>
        a.username.localeCompare(b.username)
      );

    return {
      success: true,
      users: users
    };

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


/**
 * ADMIN tạo tài khoản STAFF.
 */
function createStaff(input) {
  input = input || {};

  const username = String(input.username || "")
    .trim()
    .toLowerCase();

  const fullName = String(input.fullName || "").trim();
  const passwordHash = String(input.passwordHash || "");

  if (!/^[a-z0-9._-]{3,50}$/.test(username)) {
    throw apiError_(
      "INVALID_INPUT",
      "Username phải có 3-50 ký tự, chỉ gồm chữ thường, số, dấu chấm, gạch dưới hoặc gạch ngang."
    );
  }

  if (!fullName || fullName.length > 150) {
    throw apiError_("INVALID_INPUT", "Họ tên không hợp lệ.");
  }

  if (!isValidScryptHash_(passwordHash)) {
    throw new Error("PasswordHash không hợp lệ.");
  }

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    requireActiveAdmin_(input.actorUserId);

    const info = getUsersSheetInfo_();
    const sheet = info.sheet;
    const indexes = info.indexes;
    const values = sheet.getDataRange().getValues();

    const duplicate = values.slice(1).some(row =>
      String(row[indexes.Username] || "")
        .trim()
        .toLowerCase() === username
    );

    if (duplicate) {
      throw apiError_("CONFLICT", "Username đã tồn tại.");
    }

    const now = new Date();

    const userData = {
      UserID: Utilities.getUuid(),
      Username: username,
      PasswordHash: passwordHash,
      FullName: safeSheetText(fullName),
      Role: "STAFF",
      Status: "ACTIVE",
      CreatedAt: now
    };

    const newRow = info.headers.map(header =>
      Object.prototype.hasOwnProperty.call(userData, header)
        ? userData[header]
        : ""
    );

    const rowNumber = sheet.getLastRow() + 1;

    sheet
      .getRange(rowNumber, 1, 1, newRow.length)
      .setValues([newRow]);

    const createdAtIndex = indexes.CreatedAt;

    sheet
      .getRange(rowNumber, createdAtIndex + 1)
      .setNumberFormat("dd/MM/yyyy HH:mm:ss");

    return {
      success: true,
      message: "Tạo tài khoản STAFF thành công.",
      user: {
        userId: userData.UserID,
        username: userData.Username,
        fullName: userData.FullName,
        role: userData.Role,
        status: userData.Status,
        createdAt: now.toISOString()
      }
    };

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


/**
 * ADMIN đặt lại mật khẩu tài khoản.
 */
function resetUserPassword(input) {
  input = input || {};

  const targetUserId = String(input.userId || "").trim();
  const passwordHash = String(input.passwordHash || "");

  if (!targetUserId) {
    throw apiError_("INVALID_INPUT", "Thiếu mã tài khoản.");
  }

  if (!isValidScryptHash_(passwordHash)) {
    throw new Error("PasswordHash không hợp lệ.");
  }

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    requireActiveAdmin_(input.actorUserId);

    const info = getUsersSheetInfo_();
    const values = info.sheet.getDataRange().getValues();
    const indexes = info.indexes;

    const matches = [];

    values.slice(1).forEach((row, index) => {
      if (
        String(row[indexes.UserID] || "").trim() === targetUserId
      ) {
        matches.push(index + 2);
      }
    });

    if (matches.length !== 1) {
      throw apiError_("NOT_FOUND", "Không tìm thấy tài khoản hoặc UserID bị trùng.");
    }

    const rowNumber = matches[0];

    info.sheet
      .getRange(rowNumber, indexes.PasswordHash + 1)
      .setValue(passwordHash);

    revokeUserSessions_(targetUserId);

    return {
      success: true,
      message: "Đặt lại mật khẩu thành công."
    };

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


/**
 * ADMIN khóa hoặc mở khóa tài khoản.
 */
function updateUserStatus(input) {
  input = input || {};

  const targetUserId = String(input.userId || "").trim();

  const newStatus = String(input.status || "")
    .trim()
    .toUpperCase();

  if (!targetUserId) {
    throw apiError_("INVALID_INPUT", "Thiếu mã tài khoản.");
  }

  if (!["ACTIVE", "INACTIVE"].includes(newStatus)) {
    throw apiError_("INVALID_INPUT", "Trạng thái tài khoản không hợp lệ.");
  }

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    const actor = requireActiveAdmin_(input.actorUserId);

    const info = getUsersSheetInfo_();
    const values = info.sheet.getDataRange().getValues();
    const indexes = info.indexes;

    const matches = [];

    values.slice(1).forEach((row, index) => {
      if (
        String(row[indexes.UserID] || "").trim() === targetUserId
      ) {
        matches.push({
          rowNumber: index + 2,
          role: String(row[indexes.Role] || "").toUpperCase(),
          status: String(row[indexes.Status] || "").toUpperCase()
        });
      }
    });

    if (matches.length !== 1) {
      throw apiError_("NOT_FOUND", "Không tìm thấy tài khoản hoặc UserID bị trùng.");
    }

    const target = matches[0];

    // Không cho phép tự khóa tài khoản nếu đang là ADMIN cuối cùng.
    if (
      target.role === "ADMIN" &&
      target.status === "ACTIVE" &&
      newStatus === "INACTIVE"
    ) {
      const activeAdminCount = values.slice(1).filter(row =>
        String(row[indexes.Role] || "").toUpperCase() === "ADMIN" &&
        String(row[indexes.Status] || "").toUpperCase() === "ACTIVE"
      ).length;

      if (activeAdminCount <= 1) {
        throw apiError_(
          "CONFLICT",
          "Không thể khóa ADMIN cuối cùng đang hoạt động."
        );
      }
    }

    // Cho phép ADMIN khóa tài khoản của chính mình
    // nếu vẫn còn ADMIN ACTIVE khác.

    info.sheet
      .getRange(target.rowNumber, indexes.Status + 1)
      .setValue(newStatus);

    revokeUserSessions_(targetUserId);

    return {
      success: true,
      message: newStatus === "ACTIVE"
        ? "Đã kích hoạt tài khoản."
        : "Đã khóa tài khoản."
    };

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}



function getAdminFeedbackDetail(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      message: "Dữ liệu yêu cầu không hợp lệ."
    };
  }

  const feedbackId = String(input.feedbackId || "").trim();
  const actorUserId = String(input.actorUserId || "").trim();

  if (!feedbackId) {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      message: "Thiếu FeedbackID."
    };
  }

  // Xác thực ADMIN hoặc STAFF đang hoạt động.
  try {
    requireActiveFeedbackOperator_(actorUserId);
  } catch (error) {
    return {
      success: false,
      errorCode: "FORBIDDEN",
      message: "Tài khoản không có quyền xem chi tiết góp ý."
    };
  }

  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();

  const feedbackSheet = spreadsheet.getSheetByName(
    CONFIG.SHEETS.FEEDBACKS
  );

  const mailboxSheet = spreadsheet.getSheetByName(
    CONFIG.SHEETS.MAILBOXES
  );

  const responseSheet = spreadsheet.getSheetByName(
    CONFIG.SHEETS.RESPONSES
  );

  const historySheet = spreadsheet.getSheetByName(
    CONFIG.SHEETS.STATUS_HISTORY
  );

  const userSheet = spreadsheet.getSheetByName(
    CONFIG.SHEETS.USERS
  );

  if (
    !feedbackSheet ||
    !mailboxSheet ||
    !responseSheet ||
    !historySheet ||
    !userSheet
  ) {
    throw new Error("Không tìm thấy Sheet cần thiết.");
  }

  function readSheet(sheet) {
    const lastRow = sheet.getLastRow();
    const lastColumn = sheet.getLastColumn();

    if (lastRow < 2 || lastColumn < 1) {
      return [];
    }

    const values = sheet
      .getRange(1, 1, lastRow, lastColumn)
      .getValues();

    const headers = values[0].map(value => String(value).trim());

    return values.slice(1).map(row => {
      const item = {};

      headers.forEach((header, index) => {
        item[header] = row[index];
      });

      return item;
    });
  }

  function toIso(value) {
    if (!value) return null;

    const date = value instanceof Date
      ? value
      : new Date(value);

    return isNaN(date.getTime())
      ? null
      : date.toISOString();
  }

  const feedbacks = readSheet(feedbackSheet);
  const mailboxes = readSheet(mailboxSheet);
  const responses = readSheet(responseSheet);
  const histories = readSheet(historySheet);
  const users = readSheet(userSheet);

  // 1. Tìm góp ý.
  const feedback = feedbacks.find(item =>
    String(item.FeedbackID || "").trim() === feedbackId
  );

  if (!feedback) {
    return {
      success: false,
      errorCode: "NOT_FOUND",
      message: "Không tìm thấy góp ý."
    };
  }

  // 2. Tìm thông tin hòm thư.
  const mailbox = mailboxes.find(item =>
    String(item.MailboxID || "").trim() ===
    String(feedback.MailboxID || "").trim()
  );

  // 3. Ánh xạ UserID sang tên người dùng.
  const userMap = {};

  users.forEach(user => {
    const userId = String(user.UserID || "").trim();

    if (userId) {
      userMap[userId] = {
        fullName: String(user.FullName || ""),
        username: String(user.Username || "")
      };
    }
  });

  // 4. Lấy danh sách phản hồi.
  const feedbackResponses = responses
    .filter(item =>
      String(item.FeedbackID || "").trim() === feedbackId
    )
    .sort((a, b) => {
      return new Date(a.CreatedAt || 0).getTime() -
        new Date(b.CreatedAt || 0).getTime();
    })
    .map(item => {
      const adminId = String(item.AdminID || "").trim();
      const admin = userMap[adminId] || {};

      return {
        responseId: String(item.ResponseID || ""),
        feedbackId: feedbackId,
        adminId: adminId,
        adminName: admin.fullName || "Người quản trị",
        content: String(item.Content || ""),
        createdAt: toIso(item.CreatedAt)
      };
    });

  // 5. Lấy lịch sử thay đổi trạng thái.
  const feedbackHistory = histories
    .filter(item =>
      String(item.FeedbackID || "").trim() === feedbackId
    )
    .sort((a, b) => {
      return new Date(a.CreatedAt || 0).getTime() -
        new Date(b.CreatedAt || 0).getTime();
    })
    .map(item => {
      const changedBy = String(item.ChangedBy || "").trim();
      const user = userMap[changedBy] || {};

      return {
        historyId: String(item.HistoryID || ""),
        oldStatus: String(item.OldStatus || ""),
        newStatus: String(item.NewStatus || ""),
        changedBy: changedBy,
        changedByName: user.fullName || "Người quản trị",
        note: String(item.Note || ""),
        createdAt: toIso(item.CreatedAt)
      };
    });

  // 6. Trả dữ liệu chi tiết.
  // Không trả TrackingCodeHash hoặc PasswordHash.
  return {
    success: true,
    feedback: {
      feedbackId: String(feedback.FeedbackID || ""),
      mailboxId: String(feedback.MailboxID || ""),
      mailboxName: mailbox
        ? String(mailbox.Name || "")
        : "Hòm thư góp ý",
      location: mailbox
        ? String(mailbox.Location || "")
        : "",
      description: mailbox
        ? String(mailbox.Description || "")
        : "",
      content: String(feedback.Content || ""),
      status: String(feedback.Status || "").toUpperCase(),
      isPublic:
        feedback.IsPublic === true ||
        String(feedback.IsPublic).toUpperCase() === "TRUE",
      createdAt: toIso(feedback.CreatedAt),
      updatedAt: toIso(feedback.UpdatedAt),
      respondedAt: toIso(feedback.RespondedAt)
    },
    responses: feedbackResponses,
    history: feedbackHistory
  };
}


function updateFeedbackVisibility(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      message: "Dữ liệu cập nhật không hợp lệ."
    };
  }

  const feedbackId = String(input.feedbackId || "").trim();
  const actorUserId = String(input.actorUserId || "").trim();
  const isPublic = input.isPublic;

  if (!feedbackId || feedbackId.length > 100) {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      message: "Mã góp ý không hợp lệ."
    };
  }

  if (typeof isPublic !== "boolean") {
    return {
      success: false,
      errorCode: "INVALID_INPUT",
      message: "Trạng thái công khai không hợp lệ."
    };
  }

  if (!actorUserId) {
    return {
      success: false,
      errorCode: "UNAUTHORIZED",
      message: "Thiếu thông tin người thực hiện."
    };
  }

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    // Chỉ ADMIN và STAFF đang hoạt động mới được thực hiện.
    try {
      requireActiveFeedbackOperator_(actorUserId);
    } catch (error) {
      return {
        success: false,
        errorCode: "FORBIDDEN",
        message: "Tài khoản không có quyền thay đổi trạng thái công khai."
      };
    }

    const sheet = SpreadsheetApp
      .getActiveSpreadsheet()
      .getSheetByName(CONFIG.SHEETS.FEEDBACKS);

    if (!sheet) {
      throw new Error("Không tìm thấy Sheet Feedbacks.");
    }

    const lastRow = sheet.getLastRow();
    const lastColumn = sheet.getLastColumn();

    if (lastRow < 2 || lastColumn < 1) {
      return {
        success: false,
        errorCode: "NOT_FOUND",
        message: "Không tìm thấy góp ý."
      };
    }

    const values = sheet
      .getRange(1, 1, lastRow, lastColumn)
      .getValues();

    const headers = values[0].map(value => String(value).trim());

    const feedbackIdIndex = headers.indexOf("FeedbackID");
    const isPublicIndex = headers.indexOf("IsPublic");
    const updatedAtIndex = headers.indexOf("UpdatedAt");

    if (feedbackIdIndex === -1 || isPublicIndex === -1) {
      throw new Error("Sheet Feedbacks thiếu cột FeedbackID hoặc IsPublic.");
    }

    const rowIndex = values.findIndex((row, index) =>
      index > 0 &&
      String(row[feedbackIdIndex] || "").trim() === feedbackId
    );

    if (rowIndex === -1) {
      return {
        success: false,
        errorCode: "NOT_FOUND",
        message: "Không tìm thấy góp ý."
      };
    }

    const rowNumber = rowIndex + 1;
    const currentValue =
      values[rowIndex][isPublicIndex] === true ||
      String(values[rowIndex][isPublicIndex]).trim().toUpperCase() === "TRUE";

    if (currentValue === isPublic) {
      return {
        success: true,
        feedbackId: feedbackId,
        isPublic: isPublic,
        changed: false,
        message: isPublic
          ? "Góp ý đã được công khai."
          : "Góp ý hiện đang ở chế độ riêng tư."
      };
    }

    sheet
      .getRange(rowNumber, isPublicIndex + 1)
      .setValue(isPublic);

    const now = new Date();

    if (updatedAtIndex !== -1) {
      sheet
        .getRange(rowNumber, updatedAtIndex + 1)
        .setValue(now)
        .setNumberFormat("dd/MM/yyyy HH:mm:ss");
    }

    invalidatePublicFeedbackCache_();

    return {
      success: true,
      feedbackId: feedbackId,
      isPublic: isPublic,
      changed: true,
      updatedAt: now.toISOString(),
      message: isPublic
        ? "Đã công khai góp ý."
        : "Đã chuyển góp ý về chế độ riêng tư."
    };

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


/**
 * Lấy thông tin một Mailbox theo MailboxID.
 */
function getMailboxById(mailboxId) {
  const id = String(mailboxId || "").trim();

  if (!id) {
    return {
      success: false,
      message: "Thiếu mã hòm thư."
    };
  }

  const info = getMailboxManagementSheetInfo_();
  const sheet = info.sheet;
  const indexes = info.indexes;

  const lastRow = sheet.getLastRow();

  if (lastRow < 2) {
    return {
      success: false,
      errorCode: "NOT_FOUND",
      message: "Hòm thư không tồn tại."
    };
  }

  const values = sheet
    .getRange(2, 1, lastRow - 1, info.headers.length)
    .getValues();

  for (const row of values) {
    const currentId = String(
      row[indexes.MailboxID] || ""
    ).trim();

    if (currentId === id) {
      return {
        success: true,
        mailbox: {
          mailboxId: currentId,
          name: String(row[indexes.Name] || "").trim(),
          description: String(row[indexes.Description] || "").trim(),
          location: String(row[indexes.Location] || "").trim(),
          status: String(row[indexes.Status] || "")
            .trim()
            .toUpperCase()
        }
      };
    }
  }

  return {
    success: false,
    errorCode: "NOT_FOUND",
    message: "Không tìm thấy hòm thư."
  };
}

/**
 * Lấy phiên bản session hiện tại của tài khoản.
 * Mặc định là 1 nếu chưa từng bị thu hồi session.
 */
function getUserSessionVersion_(userId) {
  const key = "USER_SESSION_VERSION_" + userId;

  const value = PropertiesService
    .getScriptProperties()
    .getProperty(key);

  const version = Number(value || 1);

  return Number.isSafeInteger(version) && version >= 1
    ? version
    : 1;
}


/**
 * Thu hồi tất cả session cũ của một tài khoản.
 */
function revokeUserSessions_(userId) {
  const id = String(userId || "").trim();

  if (!id) {
    throw new Error("Missing userId.");
  }

  const properties = PropertiesService.getScriptProperties();

  const currentVersion = getUserSessionVersion_(id);
  const nextVersion = currentVersion + 1;

  if (!Number.isSafeInteger(nextVersion)) {
    throw new Error("Session version exceeded.");
  }

  properties.setProperty(
    "USER_SESSION_VERSION_" + id,
    String(nextVersion)
  );

  return nextVersion;
}


/**
 * Kiểm tra tài khoản và phiên bản session hiện tại.
 */
function getUserSessionStatus(input) {
  const userId = String(input.userId || "").trim();

  if (!userId) {
    return {
      success: false,
      active: false
    };
  }

  const info = getUsersSheetInfo_();
  const values = info.sheet.getDataRange().getValues();
  const indexes = info.indexes;

  const matches = values.slice(1).filter(row =>
    String(row[indexes.UserID] || "").trim() === userId
  );

  if (matches.length !== 1) {
    return {
      success: false,
      active: false
    };
  }

  const user = matches[0];

  const role = String(user[indexes.Role] || "")
    .trim()
    .toUpperCase();

  const status = String(user[indexes.Status] || "")
    .trim()
    .toUpperCase();

  return {
    success: true,
    active:
      status === "ACTIVE" &&
      ["ADMIN", "STAFF"].includes(role),
    sessionVersion: getUserSessionVersion_(userId)
  };
}


/**
 * Tạo khóa Cache từ dữ liệu đăng nhập.
 */
function getLoginRateLimitKey_(type, value) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(value),
    Utilities.Charset.UTF_8
  );

  const hash = digest
    .map(byte =>
      (byte & 0xff).toString(16).padStart(2, "0")
    )
    .join("");

  return "LOGIN_" + type + "_" + hash;
}


/**
 * Kiểm tra giới hạn đăng nhập:
 * - Tối đa 5 lần sai trên một username.
 * - Tối đa 20 lần sai trên một IP.
 * - Thời gian tính: 15 phút.
 */
function checkLoginRateLimit(input) {
  const username = String(input.username || "")
    .trim()
    .toLowerCase();

  const ip = String(input.ip || "").trim();

  if (!username) {
    return {
      success: false,
      allowed: false
    };
  }

  const cache = CacheService.getScriptCache();

  const usernameKey = getLoginRateLimitKey_(
    "USER",
    username
  );

  const usernameCount = Number(
    cache.get(usernameKey) || 0
  );

  let ipCount = 0;

  if (ip) {
    const ipKey = getLoginRateLimitKey_("IP", ip);

    ipCount = Number(cache.get(ipKey) || 0);
  }

  const allowed =
    usernameCount < 5 &&
    ipCount < 20;

  return {
    success: true,
    allowed: allowed,
    retryAfterSeconds: allowed ? 0 : 900
  };
}


/**
 * Ghi nhận một lần đăng nhập thất bại.
 */
function recordLoginFailure(input) {
  const username = String(input.username || "")
    .trim()
    .toLowerCase();

  const ip = String(input.ip || "").trim();

  if (!username) {
    return {
      success: false
    };
  }

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    const cache = CacheService.getScriptCache();

    const usernameKey = getLoginRateLimitKey_(
      "USER",
      username
    );

    const usernameCount = Number(
      cache.get(usernameKey) || 0
    );

    cache.put(
      usernameKey,
      String(usernameCount + 1),
      900
    );

    if (ip) {
      const ipKey = getLoginRateLimitKey_("IP", ip);

      const ipCount = Number(
        cache.get(ipKey) || 0
      );

      cache.put(
        ipKey,
        String(ipCount + 1),
        900
      );
    }

    return {
      success: true
    };

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


/**
 * Xóa số lần đăng nhập sai của username
 * sau khi đăng nhập thành công.
 */
function clearLoginFailures(input) {
  const username = String(input.username || "")
    .trim()
    .toLowerCase();

  if (!username) {
    return {
      success: false
    };
  }

  const cache = CacheService.getScriptCache();

  const usernameKey = getLoginRateLimitKey_(
    "USER",
    username
  );

  cache.remove(usernameKey);

  return {
    success: true
  };
}