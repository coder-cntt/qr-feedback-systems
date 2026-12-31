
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


const SENDER_HEADERS = [
  "SenderName",
  "SenderPhone",
  "SenderRank",
  "SenderUnit"
];

/**
 * Tự thêm các cột người gửi còn thiếu vào cuối Sheet Feedbacks.
 */
function ensureSenderColumns_(sheet) {
  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    const headers = sheet
      .getRange(1, 1, 1, sheet.getLastColumn())
      .getValues()[0]
      .map(header => String(header).trim());

    const missing = SENDER_HEADERS.filter(
      header => !headers.includes(header)
    );

    if (missing.length === 0) return;

    const lastNeeded = headers.length + missing.length;

    if (sheet.getMaxColumns() < lastNeeded) {
      sheet.insertColumnsAfter(
        sheet.getMaxColumns(),
        lastNeeded - sheet.getMaxColumns()
      );
    }

    sheet
      .getRange(1, headers.length + 1, 1, missing.length)
      .setValues([missing]);

    SpreadsheetApp.flush();
  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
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


// Phiên bản của file này. Xem tại /api/health để biết đã triển khai bản nào.
const CODE_VERSION = "1.3.0";

const CODE_PREFIX_PATTERN = /^[A-Z0-9]{2,10}$/;

// Bỏ các ký tự dễ nhầm: 0, 1, I, L, O.
const SECRET_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const SECRET_LENGTH = 8;


/**
 * Tạo đuôi ngẫu nhiên cho mã góp ý.
 * Dùng UUID ngẫu nhiên thay cho Math.random() vì mã này
 * cho phép đọc góp ý chưa công khai.
 */
function createFeedbackSecret_() {
  let secret = "";

  while (secret.length < SECRET_LENGTH) {
    Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      Utilities.getUuid() + Utilities.getUuid()
    ).forEach(byte => {
      const index = byte & 31;

      if (
        index < SECRET_ALPHABET.length &&
        secret.length < SECRET_LENGTH
      ) {
        secret += SECRET_ALPHABET.charAt(index);
      }
    });
  }

  return secret;
}


/**
 * Tách mã [Tiền tố]-[MailboxID]-[Số thứ tự](-[Đuôi ngẫu nhiên]).
 * Tiền tố đổi được trong Cài đặt nên chấp nhận mọi tiền tố đã từng dùng.
 * Mã cũ không có đuôi nên có thể đoán được: hasSecret = false.
 * Trả null nếu mã không thuộc hòm thư này.
 */
function parseFeedbackId_(feedbackId, mailboxId) {
  const id = String(feedbackId || "").trim();
  const codePrefix = id.split("-")[0];
  const prefix = codePrefix + "-" + mailboxId + "-";

  if (!CODE_PREFIX_PATTERN.test(codePrefix) || !id.startsWith(prefix)) {
    return null;
  }

  const match = id.substring(prefix.length).match(
    new RegExp("^(\\d+)(-[" + SECRET_ALPHABET + "]{" + SECRET_LENGTH + "})?$")
  );

  return match
    ? { sequence: Number(match[1]), hasSecret: Boolean(match[2]) }
    : null;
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

  // Rỗng khi ADMIN chọn ẩn tên đơn vị với người chưa đăng nhập.
  const unitMap = getSettings_().showUnitPublic ? getUnitMap_() : null;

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
      location: String(row[columnIndex.Location]).trim(),
      unitName: unitMap
        ? getUnitName_(unitMap, row[columnIndex.UnitID])
        : ""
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

  const actor = requireActiveFeedbackOperator_(input.actorUserId);
  const unitMap = getUnitMap_();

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

  const feedbackDueIndex = feedbackHeaders.indexOf("DueAt");
  const overdueMap = {};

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

    if (isOverdue_(status, row[feedbackDueIndex])) {
      overdueMap[mailboxId] = (overdueMap[mailboxId] || 0) + 1;
    }
  }

  const items = mailboxValues.slice(1)
    .map(row => {
      const mailboxId = String(
        row[mi.MailboxID] || ""
      ).trim();

      if (!mailboxId) return null;

      const unitId = String(row[mi.UnitID] || "").trim();

      return {
        mailboxId: mailboxId,
        unitId: unitId,
        unitName: getUnitName_(unitMap, unitId),
        canEdit: canEditMailbox_(actor, unitId),
        overdueCount: overdueMap[mailboxId] || 0,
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
    viewer: {
      role: actor.role,
      unitId: actor.unitId,
      unitName: getUnitName_(unitMap, actor.unitId)
    },
    logoPath: getSettings_().logoPath,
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
 * ADMIN chọn đơn vị phụ trách; hòm thư do STAFF tạo thuộc đơn vị của STAFF.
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

  const unitId = operator.role === "ADMIN"
    ? String(input.unitId || "").trim().toUpperCase()
    : operator.unitId;

  if (operator.role !== "ADMIN" && !unitId) {
    throw apiError_(
      "FORBIDDEN",
      "Tài khoản của bạn chưa được gán đơn vị nên chưa thể tạo hòm thư."
    );
  }

  if (unitId) {
    requireMailboxUnitColumn_(info);
    requireActiveUnit_(unitId);
  }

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

    if (unitId) {
      newRow[indexes.UnitID] = unitId;
    }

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

  const actor = requireActiveFeedbackOperator_(input.actorUserId);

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

    const oldUnitId = indexes.UnitID === undefined
      ? ""
      : String(
        sheet.getRange(rowNumber, indexes.UnitID + 1).getValues()[0][0] || ""
      ).trim();

    if (!canEditMailbox_(actor, oldUnitId)) {
      throw apiError_(
        "FORBIDDEN",
        "Hòm thư này không thuộc đơn vị của bạn nên bạn chỉ có thể xem."
      );
    }

    // Không gửi unitId nghĩa là giữ nguyên đơn vị phụ trách.
    const newUnitId = input.unitId === undefined
      ? oldUnitId
      : String(input.unitId || "").trim().toUpperCase();

    if (newUnitId !== oldUnitId) {
      if (actor.role !== "ADMIN") {
        throw apiError_(
          "FORBIDDEN",
          "Chỉ ADMIN được đổi đơn vị phụ trách hòm thư."
        );
      }

      requireMailboxUnitColumn_(info);

      if (newUnitId) {
        requireActiveUnit_(newUnitId);
      }
    }

    sheet.getRange(rowNumber, indexes.Name + 1)
      .setValue(safeSheetText(name));

    sheet.getRange(rowNumber, indexes.Description + 1)
      .setValue(safeSheetText(description));

    sheet.getRange(rowNumber, indexes.Location + 1)
      .setValue(safeSheetText(location));

    sheet.getRange(rowNumber, indexes.Status + 1)
      .setValue(status);

    let routedCount = 0;

    if (newUnitId !== oldUnitId) {
      sheet.getRange(rowNumber, indexes.UnitID + 1).setValue(newUnitId);
    }

    if (newUnitId && newUnitId !== oldUnitId) {
      routedCount = routeUnassignedFeedbacks_(
        mailboxId,
        newUnitId,
        actor.userId
      );
    }

    // Tên và địa điểm hòm thư hiện trong danh sách công khai.
    invalidatePublicFeedbackCache_();

    return {
      success: true,
      message: routedCount > 0
        ? "Cập nhật hòm thư thành công. Đã chuyển " + routedCount +
          " góp ý chưa phân công về đơn vị."
        : "Cập nhật hòm thư thành công.",
      routedCount: routedCount,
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

  const senderName = String(input.senderName || "").trim().slice(0, 100);
  const senderPhone = String(input.senderPhone || "").trim().slice(0, 20);
  const senderRank = String(input.senderRank || "").trim().slice(0, 50);
  const senderUnit = String(input.senderUnit || "").trim().slice(0, 100);

  // 2. Kiểm tra hộp thư
  const codePrefix = getSettings_().codePrefix;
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

  if (sheet.getLastColumn() < 1) {
    throw new Error("Sheet Feedbacks chưa có tiêu đề cột.");
  }

  ensureSenderColumns_(sheet);

  const lastColumn = sheet.getLastColumn();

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

      for (let i = 0; i < existingFeedbackIds.length; i++) {
        const existingMailboxId = String(
          existingMailboxIds[i][0] || ""
        ).trim();

        const existingFeedbackId = String(
          existingFeedbackIds[i][0] || ""
        ).trim();

        if (existingMailboxId === mailboxId) {
          const parsed = parseFeedbackId_(existingFeedbackId, mailboxId);

          if (
            parsed &&
            Number.isSafeInteger(parsed.sequence) &&
            parsed.sequence > maxExistingSequence
          ) {
            maxExistingSequence = parsed.sequence;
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

    // Tạo mã theo quy tắc [Tiền tố]-[MailboxID]-[Sequence]-[Đuôi ngẫu nhiên]
    feedbackId =
      codePrefix +
      "-" +
      mailboxId +
      "-" +
      String(nextSequence).padStart(6, "0") +
      "-" +
      createFeedbackSecret_();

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
      RespondedAt: "",
      // Tự về đơn vị phụ trách hòm thư; rỗng thì ADMIN xử lý.
      AssignedUnitID: mailboxResult.mailbox.unitId,
      OwnerUnitID: mailboxResult.mailbox.unitId,
      DueAt: addDays_(now, UNIT_DEADLINE_DAYS),
      SenderName: safeSheetText(senderName),
      // Dấu nháy giữ số 0 ở đầu số điện thoại.
      SenderPhone: senderPhone ? "'" + senderPhone : "",
      SenderRank: safeSheetText(senderRank),
      SenderUnit: safeSheetText(senderUnit)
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
    ["CreatedAt", "UpdatedAt", "RespondedAt", "DueAt"].forEach(name => {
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

    // Chỉ ADMIN hoặc đơn vị được phân công mới được phản hồi.
    const operator = requireActiveFeedbackOperator_(actorUserId);

    requireFeedbackProcessor_(
      operator,
      feedbackData[feedbackRowIndex][
        feedbackHeaders.indexOf("AssignedUnitID")
      ],
      feedbackData[feedbackRowIndex][
        feedbackHeaders.indexOf("EscalationState")
      ]
    );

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

    // Phản hồi có cụm từ cần che phải được xem lại; khi bật bước duyệt thì
    // mọi phản hồi mới của STAFF cũng vậy.
    // Ẩn góp ý trước khi ghi để phản hồi không kịp hiện ra ngoài.
    const isPublicIndex = feedbackHeaders.indexOf("IsPublic");
    const needsReview =
      isTrue_(feedbackData[feedbackRowIndex][isPublicIndex]) && (
        input.hasSensitiveTerms === true || (
          operator.role !== "ADMIN" &&
          getSettings_().requirePublishApproval
        )
      );

    if (needsReview) {
      feedbackSheet
        .getRange(feedbackRowIndex + 1, isPublicIndex + 1)
        .setValue(false);

      savePublicReview_(
        feedbackId,
        [{ type: "STATE", content: "PENDING" }],
        actorUserId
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

    invalidatePublicFeedbackCache_();

    return {
      success: true,
      message: needsReview
        ? "Đã gửi phản hồi. Góp ý tạm ẩn khỏi trang công khai cho đến khi bản công khai được xem lại."
        : "Gửi phản hồi thành công.",
      needsReview: needsReview,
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
 * Tra cứu góp ý bằng FeedbackID.
 *
 * Nội dung và phản hồi chỉ được trả khi:
 * - góp ý đã công khai; hoặc
 * - mã có đuôi ngẫu nhiên và góp ý đã xử lý xong
 *   (RESOLVED hoặc REJECTED).
 */

function getFeedbackById(feedbackId) {
  // 1. Kiểm tra FeedbackID
  const code = String(feedbackId || "").replace(/\s+/g, "").toUpperCase();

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

  const isPublic = isFeedbackPublic_(
    feedbackRow[feedbackIndex.Status],
    feedbackRow[feedbackIndex.IsPublic]
  );

  const parsedId = parseFeedbackId_(
    foundFeedbackId,
    String(feedbackRow[feedbackIndex.MailboxID] || "").trim()
  );

  const hasSecret = Boolean(parsedId && parsedId.hasSecret);

  const canViewContent = isPublic || (
    hasSecret && !isOpenStatus_(feedbackRow[feedbackIndex.Status])
  );

  // Chưa được xem nội dung: chỉ trả tiến độ xử lý.
  if (!canViewContent) {
    return {
      success: true,
      feedback: {
        feedbackId: foundFeedbackId,
        mailboxId: String(
          feedbackRow[feedbackIndex.MailboxID] || ""
        ),
        isPublic: false,
        hasSecret: hasSecret,
        canViewContent: false,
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

  // Chỉ người có mã đầy đủ mới đọc được nguyên văn.
  const review = hasSecret ? null : getPublicReview_();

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
          content:
            (review && review.responses[
              String(row[responseIndex.ResponseID] || "").trim()
            ]) || String(row[responseIndex.Content] || ""),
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
      isPublic: isPublic,
      hasSecret: hasSecret,
      canViewContent: true,
      content:
        (review && review.contents[foundFeedbackId]) ||
        String(feedbackRow[feedbackIndex.Content] || ""),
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
 * Đếm lượt trong mỗi 10 phút theo thiết bị và theo mạng. Cả đơn vị có thể
 * dùng chung một mạng nên giới hạn theo mạng rộng hơn.
 *
 * Hai khóa đã được băm ở Next.js, Apps Script không nhận địa chỉ IP.
 */
function consumeRateLimit_(prefix, input, limits) {
  const WINDOW_MS = 10 * 60 * 1000;
  const now = Date.now();
  const windowStart = Math.floor(now / WINDOW_MS) * WINDOW_MS;
  const secondsRemaining = Math.max(
    1,
    Math.ceil((windowStart + WINDOW_MS - now) / 1000)
  );

  const cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    for (const scope of ["device", "network"]) {
      const key = String((input && input[scope + "Key"]) || "");

      if (!/^[a-f0-9]{64}$/.test(key)) {
        throw new Error("Invalid rate limit key: " + scope);
      }

      const cacheKey = [prefix, scope, windowStart, key].join("_");
      const count = Number(cache.get(cacheKey) || 0);

      if (count >= limits[scope]) {
        return {
          success: true,
          allowed: false,
          retryAfterSeconds: secondsRemaining
        };
      }

      cache.put(cacheKey, String(count + 1), secondsRemaining + 5);
    }

    return { success: true, allowed: true };
  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


function consumeFeedbackLookupRateLimit(input) {
  return consumeRateLimit_("feedback_lookup_rate", input, { device: 10, network: 60 });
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

function consumeFeedbackRateLimit(input) {
  return consumeRateLimit_("feedback_rate", input, { device: 5, network: 60 });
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
        version: CODE_VERSION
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
    // Tên mới để bản Code.gs cũ báo lỗi thay vì công khai nguyên văn.
    case "reviewFeedbackVisibility":
      return updateFeedbackVisibility(data);

    case "getPublicSettings":
      return { success: true, settings: getSettings_() };

    case "getAdminSettings":
      return getAdminSettings(data);

    case "updateSettings":
      return updateSettings(data);

    case "getReportData":
      return getReportData(data);

    case "getTopics":
      requireActiveFeedbackOperator_(data.actorUserId);
      return { success: true, topics: getTopics_() };

    case "updateTopics":
      return updateTopics(data);

    case "setFeedbackTopics":
      return setFeedbackTopics(data);
    
    case "listUnits":
      return listUnits(data);

    case "createUnit":
      return createUnit(data);

    case "updateUnit":
      return updateUnit(data);

    case "updateUserUnit":
      return updateUserUnit(data);

    case "assignFeedbackUnit":
      return assignFeedbackUnit(data);

    case "escalateFeedback":
      return escalateFeedback(data);

    case "respondEscalation":
      return respondEscalation(data);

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

    // Chỉ ADMIN hoặc đơn vị được phân công mới được xử lý.
    requireFeedbackProcessor_(
      actor,
      feedbackRow[feedbackHeaders.indexOf("AssignedUnitID")],
      feedbackRow[feedbackHeaders.indexOf("EscalationState")]
    );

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

    // Mở lại góp ý đã đóng thì tính lại thời hạn.
    const dueAtIndex = feedbackHeaders.indexOf("DueAt");

    if (
      dueAtIndex !== -1 &&
      !isOpenStatus_(oldStatus) &&
      isOpenStatus_(newStatus)
    ) {
      feedbackSheet
        .getRange(feedbackRowNumber, dueAtIndex + 1)
        .setValue(addDays_(now, UNIT_DEADLINE_DAYS))
        .setNumberFormat("dd/MM/yyyy HH:mm:ss");
    }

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

  // Người ngoài chỉ thấy, và chỉ tìm được, trên bản đã duyệt.
  const review = getPublicReview_();

  function publicContent(feedback) {
    return review.contents[String(feedback.FeedbackID || "").trim()] ||
      String(feedback.Content || "");
  }

  const responseMap = {};

  responses.forEach(response => {
    const feedbackId = String(response.FeedbackID || "").trim();

    if (!feedbackId) return;

    if (!responseMap[feedbackId]) {
      responseMap[feedbackId] = [];
    }

    responseMap[feedbackId].push({
      responseId: String(response.ResponseID || ""),
      content:
        review.responses[String(response.ResponseID || "").trim()] ||
        String(response.Content || ""),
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
      const content = publicContent(feedback);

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
        content: publicContent(feedback),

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

  const actor = requireActiveFeedbackOperator_(input.actorUserId);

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

  // "" = tất cả, NONE = chưa phân công, MINE = đơn vị của người xem,
  // hoặc một UnitID cụ thể.
  const unitFilter = String(input.unitId || "").trim().toUpperCase();

  // Lọc nhanh: OVERDUE, PENDING, ADMIN_REVIEW, ESCALATED, APPROVAL.
  const viewFilter = String(input.view || "").trim().toUpperCase();

  if (
    viewFilter &&
    !["OVERDUE", "PENDING", "ADMIN_REVIEW", "ESCALATED", "APPROVAL"]
      .includes(viewFilter)
  ) {
    throw apiError_("INVALID_INPUT", "Bộ lọc không hợp lệ.");
  }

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

  const unitMap = getUnitMap_();
  const review = getPublicReview_();

  // Thống kê toàn bộ góp ý, không phụ thuộc bộ lọc.
  const stats = {
    total: feedbacks.length,
    NEW: 0,
    RECEIVED: 0,
    IN_PROGRESS: 0,
    RESOLVED: 0,
    REJECTED: 0,
    // Chưa phân công và chưa xử lý xong.
    UNASSIGNED: 0,
    // Của đơn vị người xem và chưa xử lý xong.
    MY_UNIT_OPEN: 0,
    MY_UNIT_NEW: 0,
    MY_UNIT_IN_PROGRESS: 0,
    // ADMIN: toàn hệ thống. STAFF: đơn vị của mình.
    OVERDUE: 0,
    PENDING: 0,
    ADMIN_REVIEW: 0,
    ESCALATED: 0,
    // Chờ duyệt công khai.
    APPROVAL: 0
  };

  const isAdmin = actor.role === "ADMIN";

  function matchesView(feedback, view) {
    const isMine = actor.unitId !== "" &&
      String(feedback.AssignedUnitID || "").trim() === actor.unitId;

    // Góp ý chờ duyệt thường đã giải quyết xong.
    if (view === "APPROVAL") {
      return getVisibility_(feedback, review) === "PENDING" &&
        (isAdmin || isMine);
    }

    if (!isOpenStatus_(feedback.Status)) return false;

    const state = getEscalationState_(feedback.EscalationState);

    switch (view) {
      case "OVERDUE":
        return isOverdue_(feedback.Status, feedback.DueAt);

      case "PENDING":
        return state === "PENDING" && (isAdmin || isMine);

      case "ADMIN_REVIEW":
        return state === "ADMIN_REVIEW";

      // Đã kiến nghị lên và chưa được trả lại.
      case "ESCALATED":
        return ["PENDING", "ACCEPTED", "ADMIN_REVIEW"].includes(state) && (
          isAdmin || (
            actor.unitId !== "" &&
            String(feedback.OwnerUnitID || "").trim() === actor.unitId
          )
        );
    }

    return false;
  }

  feedbacks.forEach(feedback => {
    const status = String(feedback.Status || "")
      .trim()
      .toUpperCase();

    if (Object.prototype.hasOwnProperty.call(stats, status)) {
      stats[status]++;
    }

    ["PENDING", "ADMIN_REVIEW", "ESCALATED", "APPROVAL"].forEach(view => {
      if (matchesView(feedback, view)) stats[view]++;
    });

    if (
      matchesView(feedback, "OVERDUE") && (
        isAdmin || (
          actor.unitId !== "" &&
          String(feedback.AssignedUnitID || "").trim() === actor.unitId
        )
      )
    ) {
      stats.OVERDUE++;
    }

    if (status !== "RESOLVED" && status !== "REJECTED") {
      const unitId = String(feedback.AssignedUnitID || "").trim();

      if (!unitId) {
        stats.UNASSIGNED++;
      } else if (unitId === actor.unitId) {
        stats.MY_UNIT_OPEN++;

        if (status === "NEW") stats.MY_UNIT_NEW++;
        if (status === "IN_PROGRESS") stats.MY_UNIT_IN_PROGRESS++;
      }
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

    const unitId = String(feedback.AssignedUnitID || "").trim();

    if (unitFilter === "NONE") {
      if (unitId) return false;
    } else if (unitFilter === "MINE") {
      if (!actor.unitId || unitId !== actor.unitId) return false;
    } else if (unitFilter && unitId !== unitFilter) {
      return false;
    }

    if (viewFilter && !matchesView(feedback, viewFilter)) {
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

  const pageRows = filtered.slice(start, start + pageSize);

  // Chỉ đọc phản hồi khi trang này có góp ý chờ duyệt.
  const pendingResponses = getPendingResponses_(pageRows, review);

  const items = pageRows
    .map(feedback => {
      const mailboxId = String(feedback.MailboxID || "").trim();
      const mailbox = mailboxMap[mailboxId] || {};
      const unitId = String(feedback.AssignedUnitID || "").trim();

      return {
        feedbackId: String(feedback.FeedbackID || ""),
        mailboxId: mailboxId,
        mailboxName: mailbox.name || "Hòm thư góp ý",
        location: mailbox.location || "",
        assignedUnitId: unitId,
        assignedUnitName: getUnitName_(unitMap, unitId),
        ownerUnitName: getUnitName_(unitMap, feedback.OwnerUnitID),
        escalationState: getEscalationState_(feedback.EscalationState),
        dueAt: isOpenStatus_(feedback.Status) ? toIso(feedback.DueAt) : null,
        canProcess: canProcessFeedback_(
          actor,
          unitId,
          feedback.EscalationState
        ),
        content: String(feedback.Content || ""),
        status: String(feedback.Status || "").toUpperCase(),
        isPublic: isTrue_(feedback.IsPublic),
        visibility: getVisibility_(feedback, review),
        // Next.js dùng để gắn nhãn "Cần đọc kỹ", không gửi về trình duyệt.
        publicTexts: getVisibility_(feedback, review) === "PRIVATE"
          ? []
          : [
              review.contents[String(feedback.FeedbackID || "").trim()] ||
                String(feedback.Content || "")
            ].concat(
              pendingResponses[String(feedback.FeedbackID || "").trim()] || []
            ),
        createdAt: toIso(feedback.CreatedAt),
        updatedAt: toIso(feedback.UpdatedAt),
        respondedAt: toIso(feedback.RespondedAt)
      };
    });

  return {
    success: true,
    viewer: {
      role: actor.role,
      unitId: actor.unitId,
      unitName: getUnitName_(unitMap, actor.unitId)
    },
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

  // Không bắt buộc: -1 nếu chưa chạy setupUnitAssignment().
  indexes.UnitID = headers.indexOf("UnitID");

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
    role: role,
    unitId: String(user[indexes.UnitID] || "").trim()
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

    const unitMap = getUnitMap_();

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
        unitId: String(row[indexes.UnitID] || "").trim(),
        unitName: getUnitName_(unitMap, row[indexes.UnitID]),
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
  const unitId = String(input.unitId || "").trim().toUpperCase();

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

    if (unitId) {
      requireUserUnitColumn_(info);
      requireActiveUnit_(unitId);
    }

    const now = new Date();

    const userData = {
      UserID: Utilities.getUuid(),
      Username: username,
      PasswordHash: passwordHash,
      FullName: safeSheetText(fullName),
      Role: "STAFF",
      Status: "ACTIVE",
      UnitID: unitId,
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
        unitId: unitId,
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
  let actor;

  try {
    actor = requireActiveFeedbackOperator_(actorUserId);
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

  const review = getPublicReview_();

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
        // null: bản công khai giống nguyên văn.
        publicContent:
          review.responses[String(item.ResponseID || "").trim()] || null,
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

  // 6. Lấy lịch sử phân công đơn vị.
  const unitMap = getUnitMap_();
  const assignedUnitId = String(feedback.AssignedUnitID || "").trim();

  const escalationState = getEscalationState_(feedback.EscalationState);
  const isOpen = isOpenStatus_(feedback.Status);
  const isMyUnit = actor.unitId !== "" && actor.unitId === assignedUnitId;

  const assignmentSheet = spreadsheet.getSheetByName(
    CONFIG.SHEETS.ASSIGNMENT_HISTORY
  );

  const assignments = (assignmentSheet ? readSheet(assignmentSheet) : [])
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
        action: String(item.Action || ""),
        fromUnitName: getUnitName_(unitMap, item.FromUnitID),
        toUnitName: getUnitName_(unitMap, item.ToUnitID),
        changedByName: user.fullName || "Người quản trị",
        note: String(item.Note || ""),
        createdAt: toIso(item.CreatedAt)
      };
    });

  // 7. Trả dữ liệu chi tiết.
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
      assignedUnitId: assignedUnitId,
      assignedUnitName: getUnitName_(unitMap, assignedUnitId),
      ownerUnitName: getUnitName_(unitMap, feedback.OwnerUnitID),
      escalationState: escalationState,
      dueAt: isOpen ? toIso(feedback.DueAt) : null,
      canProcess: canProcessFeedback_(
        actor,
        assignedUnitId,
        escalationState
      ),
      canPublish:
        actor.role === "ADMIN" ||
        !getSettings_().requirePublishApproval,
      canAssign: actor.role === "ADMIN",
      canEscalate:
        isOpen &&
        isMyUnit &&
        ["", "RETURNED"].includes(escalationState) &&
        Boolean(unitMap[assignedUnitId]) &&
        unitMap[assignedUnitId].type === "UNIT",
      canRespondEscalation:
        isOpen && isMyUnit && escalationState === "PENDING",
      content: String(feedback.Content || ""),
      publicContent: review.contents[feedbackId] || null,
      // null: chưa xác nhận lĩnh vực.
      topicId: getFeedbackTopics_()[feedbackId] || null,
      status: String(feedback.Status || "").toUpperCase(),
      isPublic: isTrue_(feedback.IsPublic),
      visibility: getVisibility_(feedback, review),
      createdAt: toIso(feedback.CreatedAt),
      updatedAt: toIso(feedback.UpdatedAt),
      respondedAt: toIso(feedback.RespondedAt)
    },
    responses: feedbackResponses,
    history: feedbackHistory,
    assignments: assignments,
    // Thông tin người gửi chỉ trả cho tài khoản ADMIN.
    sender: actor.role === "ADMIN"
      ? {
          name: String(feedback.SenderName || ""),
          phone: String(feedback.SenderPhone || ""),
          rank: String(feedback.SenderRank || ""),
          unit: String(feedback.SenderUnit || "")
        }
      : null
  };
}


/**
 * Công khai, đề nghị công khai hoặc thu hồi một góp ý.
 *
 * Người có quyền duyệt phải gửi kèm bản công khai của góp ý và của mọi
 * phản hồi. STAFF chỉ tạo được đề nghị khi hệ thống bật duyệt.
 */
function updateFeedbackVisibility(input) {
  const feedbackId = String(input.feedbackId || "").trim();
  const isPublic = input.isPublic;

  if (!feedbackId || feedbackId.length > 100) {
    throw apiError_("INVALID_INPUT", "Mã góp ý không hợp lệ.");
  }

  if (typeof isPublic !== "boolean") {
    throw apiError_("INVALID_INPUT", "Trạng thái công khai không hợp lệ.");
  }

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    const actor = requireActiveFeedbackOperator_(input.actorUserId);
    const table = readTable_(CONFIG.SHEETS.FEEDBACKS, [
      "FeedbackID",
      "Content",
      "IsPublic",
      "UpdatedAt",
      "AssignedUnitID",
      "EscalationState"
    ]);
    const rowIndex = table.rows.findIndex(row =>
      String(row[table.indexes.FeedbackID] || "").trim() === feedbackId
    );

    if (rowIndex === -1) {
      throw apiError_("NOT_FOUND", "Không tìm thấy góp ý.");
    }

    const feedback = {};

    table.headers.forEach((header, index) => {
      feedback[header] = table.rows[rowIndex][index];
    });

    // Chỉ ADMIN hoặc đơn vị được phân công mới được thay đổi.
    requireFeedbackProcessor_(
      actor,
      feedback.AssignedUnitID,
      feedback.EscalationState
    );

    const review = getPublicReview_();
    const current = getVisibility_(feedback, review);
    const canPublish =
      actor.role === "ADMIN" || !getSettings_().requirePublishApproval;

    let visibility = "PRIVATE";

    if (isPublic) {
      visibility = canPublish || current === "PUBLIC" ? "PUBLIC" : "PENDING";
    }

    const changed = visibility !== current;
    const records = isPublic && canPublish
      ? getPublicVersionRecords_(feedbackId, feedback, input, review)
      : [];

    if (changed) {
      records.push({ type: "STATE", content: visibility });
    }

    // Ghi bản đã duyệt trước, rồi mới cho hiện ra ngoài.
    if (records.length > 0) {
      const saved = savePublicReview_(feedbackId, records, actor.userId);

      // Không có nơi lưu thì chỉ cho công khai nguyên văn hoặc thu hồi.
      if (
        !saved &&
        (visibility === "PENDING" || records.some(item => item.required))
      ) {
        throwReviewSetupRequired_();
      }
    }

    if (isTrue_(feedback.IsPublic) !== (visibility === "PUBLIC")) {
      updateRecord_(table, rowIndex, { IsPublic: visibility === "PUBLIC" });
    }

    if (changed) {
      updateRecord_(table, rowIndex, { UpdatedAt: new Date() });
    }

    invalidatePublicFeedbackCache_();

    const messages = {
      PUBLIC: changed ? "Đã công khai góp ý." : "Đã cập nhật bản công khai.",
      PENDING: "Đã gửi ADMIN duyệt. Góp ý chưa hiện trên trang công khai.",
      PRIVATE: current === "PENDING"
        ? "Đã hủy đề nghị công khai."
        : "Đã chuyển góp ý về chế độ riêng tư."
    };

    return {
      success: true,
      feedbackId: feedbackId,
      isPublic: visibility === "PUBLIC",
      visibility: visibility,
      changed: changed,
      message: messages[visibility]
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
      const unitId = String(row[indexes.UnitID] || "").trim();
      const unit = unitId ? getUnitMap_()[unitId] : null;

      return {
        success: true,
        mailbox: {
          mailboxId: currentId,
          name: String(row[indexes.Name] || "").trim(),
          description: String(row[indexes.Description] || "").trim(),
          location: String(row[indexes.Location] || "").trim(),
          status: String(row[indexes.Status] || "")
            .trim()
            .toUpperCase(),
          // Đơn vị ngừng hoạt động không nhận góp ý mới.
          unitId: unit && unit.status === "ACTIVE" ? unitId : "",
          unitName:
            unit &&
            unit.status === "ACTIVE" &&
            getSettings_().showUnitPublic
              ? unit.name
              : ""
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


/* =========================================================
 * ĐƠN VỊ VÀ PHÂN CÔNG GÓP Ý
 *
 * - ADMIN gán hòm thư cho đơn vị; góp ý mới tự về đơn vị đó.
 * - STAFF xem được mọi góp ý nhưng chỉ xử lý góp ý của đơn vị mình.
 * - Đơn vị kiến nghị lên phòng ban cấp trên; phòng ban tiếp nhận
 *   hoặc trả lại. Từ lần kiến nghị thứ hai, ADMIN quyết định.
 *
 * Feedbacks.EscalationState:
 *   ""           chưa kiến nghị
 *   PENDING      chờ phòng ban trả lời
 *   ACCEPTED     phòng ban đã tiếp nhận
 *   RETURNED     phòng ban đã trả lại đơn vị
 *   ADMIN_REVIEW kiến nghị từ lần thứ hai, chờ ADMIN quyết định
 * ========================================================= */

const UNIT_DEADLINE_DAYS = 7;
const DEPARTMENT_DEADLINE_DAYS = 3;

// Tạo sẵn một lần khi chạy setupUnitAssignment().
const DEFAULT_UNITS = [
  ["Tiểu đoàn 14", "UNIT"],
  ["Tiểu đoàn 15", "UNIT"],
  ["Tiểu đoàn 16", "UNIT"],
  ["Phòng Chính trị", "DEPARTMENT"],
  ["Phòng Hậu cần - Kỹ thuật", "DEPARTMENT"],
  ["Phòng Tham mưu", "DEPARTMENT"]
];

const FEEDBACK_UNIT_HEADERS = [
  "AssignedUnitID",
  "OwnerUnitID",
  "EscalationState",
  "EscalationCount",
  "DueAt"
];

const UNIT_HEADERS = [
  "UnitID",
  "Name",
  "Description",
  "Status",
  "CreatedAt",
  // UNIT: đơn vị cơ sở. DEPARTMENT: phòng ban cấp trên.
  "Type"
];

const ASSIGNMENT_HISTORY_HEADERS = [
  "HistoryID",
  "FeedbackID",
  "FromUnitID",
  "ToUnitID",
  "ChangedBy",
  "Note",
  "CreatedAt",
  // ASSIGN, MAILBOX, ESCALATE, ADMIN_REVIEW, ACCEPT, RETURN
  "Action"
];


/**
 * Chạy trong trình soạn thảo Apps Script mỗi khi nâng cấp.
 *
 * - Tạo sheet Units, AssignmentHistory và thêm các cột còn thiếu.
 * - Tạo sẵn DEFAULT_UNITS (chỉ một lần).
 * - Đặt thời hạn cho góp ý đang mở nhưng chưa có thời hạn.
 *
 * Không xóa hay ghi đè dữ liệu cũ; chạy lại nhiều lần vẫn an toàn.
 */
function setupUnitAssignment() {
  requireUnitConfig_();

  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();

  function ensureHeaders(sheetName, requiredHeaders, createIfMissing) {
    let sheet = spreadsheet.getSheetByName(sheetName);

    if (!sheet) {
      if (!createIfMissing) {
        throw new Error("Không tìm thấy Sheet " + sheetName + ".");
      }

      sheet = spreadsheet.insertSheet(sheetName);
    }

    const lastColumn = sheet.getLastColumn();

    const headers = lastColumn < 1
      ? []
      : sheet
        .getRange(1, 1, 1, lastColumn)
        .getValues()[0]
        .map(value => String(value).trim());

    requiredHeaders
      .filter(header => !headers.includes(header))
      .forEach(header => {
        const column = headers.length + 1;

        if (column > sheet.getMaxColumns()) {
          sheet.insertColumnAfter(sheet.getMaxColumns());
        }

        sheet.getRange(1, column).setValue(header);
        headers.push(header);

        console.log("Đã thêm cột " + sheetName + "." + header);
      });
  }

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    ensureHeaders(CONFIG.SHEETS.UNITS, UNIT_HEADERS, true);
    ensureHeaders(
      CONFIG.SHEETS.ASSIGNMENT_HISTORY,
      ASSIGNMENT_HISTORY_HEADERS,
      true
    );
    ensureHeaders(CONFIG.SHEETS.USERS, ["UnitID"], false);
    ensureHeaders(CONFIG.SHEETS.MAILBOXES, ["UnitID"], false);
    ensureHeaders(CONFIG.SHEETS.FEEDBACKS, FEEDBACK_UNIT_HEADERS, false);

    SpreadsheetApp.flush();

    seedDefaultUnits_();
    backfillFeedbacks_();

    SpreadsheetApp.flush();
  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }

  return testConnection();
}


/**
 * Config.gs cũ thiếu tên sheet Units: insertSheet(undefined) sẽ tạo
 * ra "Sheet6", "Sheet7"... nên phải dừng ngay.
 */
function requireUnitConfig_() {
  if (!CONFIG.SHEETS.UNITS || !CONFIG.SHEETS.ASSIGNMENT_HISTORY) {
    throw apiError_(
      "SETUP_REQUIRED",
      "Config.gs là bản cũ: thiếu UNITS hoặc ASSIGNMENT_HISTORY. " +
      "Hãy chép Config.gs mới từ repository."
    );
  }
}


function seedDefaultUnits_() {
  const properties = PropertiesService.getScriptProperties();

  if (properties.getProperty("DEFAULT_UNITS_CREATED")) return;

  DEFAULT_UNITS.forEach(([name, type]) => {
    const table = readTable_(CONFIG.SHEETS.UNITS, UNIT_HEADERS);

    const rowIndex = table.rows.findIndex(row =>
      String(row[table.indexes.Name] || "")
        .trim().toLowerCase() === name.toLowerCase()
    );

    if (rowIndex === -1) {
      appendRecord_(table, {
        UnitID: getNextUnitId_(table),
        Name: name,
        Status: "ACTIVE",
        CreatedAt: new Date(),
        Type: type
      });
    } else if (!table.rows[rowIndex][table.indexes.Type]) {
      table.sheet
        .getRange(rowIndex + 2, table.indexes.Type + 1)
        .setValue(type);
    }
  });

  properties.setProperty("DEFAULT_UNITS_CREATED", "1");
}


/**
 * Góp ý đang mở chưa có thời hạn được tính từ lúc nâng cấp,
 * tránh báo quá hạn hàng loạt.
 */
function backfillFeedbacks_() {
  const table = readTable_(
    CONFIG.SHEETS.FEEDBACKS,
    ["Status"].concat(FEEDBACK_UNIT_HEADERS)
  );

  const { AssignedUnitID, OwnerUnitID, DueAt, Status } = table.indexes;
  const dueAt = addDays_(new Date(), UNIT_DEADLINE_DAYS);

  table.rows.forEach(row => {
    if (!row[OwnerUnitID] && row[AssignedUnitID]) {
      row[OwnerUnitID] = row[AssignedUnitID];
    }

    if (!row[DueAt] && isOpenStatus_(row[Status])) {
      row[DueAt] = dueAt;
    }
  });

  writeColumns_(table, ["OwnerUnitID", "DueAt"]);
}


/**
 * Ghi lại toàn bộ dữ liệu của các cột từ table.rows.
 */
function writeColumns_(table, headers) {
  if (table.rows.length === 0) return;

  headers.forEach(header => {
    const index = table.indexes[header];

    const range = table.sheet.getRange(2, index + 1, table.rows.length, 1);

    range.setValues(table.rows.map(row => [row[index]]));

    if (header.endsWith("At")) {
      range.setNumberFormat("dd/MM/yyyy HH:mm:ss");
    }
  });
}


/**
 * Ghi các trường của một dòng. rowIndex tính trong table.rows.
 */
function updateRecord_(table, rowIndex, fields) {
  Object.keys(fields).forEach(header => {
    const range = table.sheet
      .getRange(rowIndex + 2, table.indexes[header] + 1);

    range.setValue(fields[header]);

    if (fields[header] instanceof Date) {
      range.setNumberFormat("dd/MM/yyyy HH:mm:ss");
    }
  });
}


function addDays_(date, days) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}


function isOverdue_(status, dueAt) {
  if (!dueAt || !isOpenStatus_(status)) return false;

  const time = new Date(dueAt).getTime();

  return !isNaN(time) && time < Date.now();
}


function getEscalationState_(value) {
  return String(value || "").trim().toUpperCase();
}


function canEditMailbox_(actor, mailboxUnitId) {
  return actor.role === "ADMIN" || (
    actor.unitId !== "" && actor.unitId === mailboxUnitId
  );
}


function requireMailboxUnitColumn_(info) {
  if (info.indexes.UnitID === undefined) {
    throwSetupRequired_("Mailboxes.UnitID");
  }
}


/**
 * Chỉ người đã đăng nhập quản trị mới gặp lỗi này nên
 * có thể nêu rõ cách khắc phục.
 */
function throwSetupRequired_(missing) {
  throw apiError_(
    "SETUP_REQUIRED",
    "Google Sheets chưa được nâng cấp (thiếu " + missing + "). " +
    "ADMIN hãy chạy hàm setupUnitAssignment trong Apps Script."
  );
}


/**
 * Đọc một sheet kèm vị trí các cột bắt buộc.
 */
function readTable_(sheetName, requiredHeaders) {
  requireUnitConfig_();

  const sheet = SpreadsheetApp
    .getActiveSpreadsheet()
    .getSheetByName(sheetName);

  if (!sheet || sheet.getLastColumn() < 1) {
    throwSetupRequired_("sheet " + sheetName);
  }

  const values = sheet.getDataRange().getValues();
  const headers = values[0].map(value => String(value).trim());
  const indexes = {};

  headers.forEach((header, index) => {
    indexes[header] = index;
  });

  const missing = requiredHeaders.filter(
    header => !headers.includes(header)
  );

  if (missing.length > 0) {
    throwSetupRequired_("cột " + sheetName + "." + missing.join(", "));
  }

  return {
    sheet: sheet,
    headers: headers,
    indexes: indexes,
    rows: values.slice(1)
  };
}


/**
 * Thêm một dòng theo tên cột.
 */
function appendRecord_(table, record) {
  const row = table.headers.map(header =>
    Object.prototype.hasOwnProperty.call(record, header)
      ? record[header]
      : ""
  );

  const rowNumber = table.sheet.getLastRow() + 1;

  table.sheet
    .getRange(rowNumber, 1, 1, row.length)
    .setValues([row]);

  table.sheet
    .getRange(rowNumber, table.indexes.CreatedAt + 1)
    .setNumberFormat("dd/MM/yyyy HH:mm:ss");
}


/**
 * Ánh xạ UnitID sang thông tin đơn vị.
 * Trả về rỗng nếu chưa có sheet Units.
 */
function getUnitMap_() {
  const map = {};

  // Người gửi góp ý cũng dùng hàm này nên không báo lỗi khi chưa nâng cấp.
  if (!CONFIG.SHEETS.UNITS) return map;

  const sheet = SpreadsheetApp
    .getActiveSpreadsheet()
    .getSheetByName(CONFIG.SHEETS.UNITS);

  if (!sheet || sheet.getLastRow() < 2) {
    return map;
  }

  const table = readTable_(CONFIG.SHEETS.UNITS, ["UnitID", "Name", "Status"]);

  table.rows.forEach(row => {
    const unitId = String(row[table.indexes.UnitID] || "").trim();

    if (!unitId) return;

    map[unitId] = {
      name: String(row[table.indexes.Name] || ""),
      status: String(row[table.indexes.Status] || "").trim().toUpperCase(),
      type: getUnitType_(row[table.indexes.Type])
    };
  });

  return map;
}


function getUnitType_(value) {
  return String(value || "").trim().toUpperCase() === "DEPARTMENT"
    ? "DEPARTMENT"
    : "UNIT";
}


function getUnitName_(unitMap, unitId) {
  const id = String(unitId || "").trim();

  if (!id) return "";

  return unitMap[id] ? unitMap[id].name : id;
}


function requireActiveUnit_(unitId) {
  const unit = getUnitMap_()[unitId];

  if (!unit) {
    throw apiError_("NOT_FOUND", "Không tìm thấy đơn vị.");
  }

  if (unit.status !== "ACTIVE") {
    throw apiError_("CONFLICT", "Đơn vị này đã ngừng hoạt động.");
  }

  return unit;
}


function requireUserUnitColumn_(info) {
  if (info.indexes.UnitID === -1) {
    throwSetupRequired_("cột Users.UnitID");
  }
}


/**
 * ADMIN xử lý được mọi góp ý.
 * STAFF chỉ xử lý góp ý đang được phân công cho đơn vị mình.
 */
function canProcessFeedback_(actor, assignedUnitId, escalationState) {
  if (actor.role === "ADMIN") return true;

  // Đang chờ phòng ban hoặc ADMIN trả lời thì chưa ai được xử lý.
  if (
    ["PENDING", "ADMIN_REVIEW"].includes(getEscalationState_(escalationState))
  ) {
    return false;
  }

  const unitId = String(assignedUnitId || "").trim();

  return unitId !== "" && unitId === actor.unitId;
}


function requireFeedbackProcessor_(actor, assignedUnitId, escalationState) {
  if (canProcessFeedback_(actor, assignedUnitId, escalationState)) return;

  if (!actor.unitId) {
    throw apiError_(
      "FORBIDDEN",
      "Tài khoản của bạn chưa được gán đơn vị. Vui lòng liên hệ ADMIN."
    );
  }

  if (actor.unitId === String(assignedUnitId || "").trim()) {
    throw apiError_(
      "CONFLICT",
      getEscalationState_(escalationState) === "PENDING"
        ? "Hãy tiếp nhận kiến nghị trước khi xử lý góp ý."
        : "Kiến nghị đang chờ ADMIN quyết định nên chưa thể xử lý."
    );
  }

  throw apiError_(
    "FORBIDDEN",
    String(assignedUnitId || "").trim()
      ? "Góp ý này thuộc đơn vị khác nên bạn chỉ có thể xem."
      : "Hòm thư của góp ý này chưa có đơn vị phụ trách nên bạn chỉ có thể xem."
  );
}


/**
 * Danh sách đơn vị. ADMIN và STAFF đều xem được.
 */
function listUnits(input) {
  input = input || {};

  requireActiveFeedbackOperator_(input.actorUserId);

  const units = readTable_(CONFIG.SHEETS.UNITS, UNIT_HEADERS);
  const users = getUsersSheetInfo_();
  const feedbacks = readTable_(
    CONFIG.SHEETS.FEEDBACKS,
    ["Status", "AssignedUnitID"]
  );

  requireUserUnitColumn_(users);

  const mailboxes = readTable_(CONFIG.SHEETS.MAILBOXES, ["UnitID"]);
  const mailboxCount = {};

  mailboxes.rows.forEach(row => {
    const unitId = String(row[mailboxes.indexes.UnitID] || "").trim();

    if (unitId) {
      mailboxCount[unitId] = (mailboxCount[unitId] || 0) + 1;
    }
  });

  const staffCount = {};
  const openCount = {};
  const totalCount = {};

  users.sheet.getDataRange().getValues().slice(1).forEach(row => {
    const unitId = String(row[users.indexes.UnitID] || "").trim();

    if (
      unitId &&
      String(row[users.indexes.Status] || "")
        .trim().toUpperCase() === "ACTIVE"
    ) {
      staffCount[unitId] = (staffCount[unitId] || 0) + 1;
    }
  });

  feedbacks.rows.forEach(row => {
    const unitId = String(
      row[feedbacks.indexes.AssignedUnitID] || ""
    ).trim();

    if (!unitId) return;

    totalCount[unitId] = (totalCount[unitId] || 0) + 1;

    if (isOpenStatus_(row[feedbacks.indexes.Status])) {
      openCount[unitId] = (openCount[unitId] || 0) + 1;
    }
  });

  return {
    success: true,
    units: units.rows
      .map(row => {
        const unitId = String(row[units.indexes.UnitID] || "").trim();

        return {
          unitId: unitId,
          name: String(row[units.indexes.Name] || ""),
          type: getUnitType_(row[units.indexes.Type]),
          mailboxCount: mailboxCount[unitId] || 0,
          description: String(row[units.indexes.Description] || ""),
          status: String(row[units.indexes.Status] || "")
            .trim().toUpperCase(),
          staffCount: staffCount[unitId] || 0,
          openCount: openCount[unitId] || 0,
          totalCount: totalCount[unitId] || 0
        };
      })
      .filter(unit => unit.unitId !== "")
  };
}


function isOpenStatus_(status) {
  return !["RESOLVED", "REJECTED"].includes(
    String(status || "").trim().toUpperCase()
  );
}


function validateUnitInput_(input) {
  const name = String(input.name || "").trim();
  const description = String(input.description || "").trim();

  if (!name) {
    throw apiError_("INVALID_INPUT", "Vui lòng nhập tên đơn vị.");
  }

  if (name.length > 200) {
    throw apiError_(
      "INVALID_INPUT",
      "Tên đơn vị không được vượt quá 200 ký tự."
    );
  }

  if (description.length > 1000) {
    throw apiError_(
      "INVALID_INPUT",
      "Mô tả không được vượt quá 1000 ký tự."
    );
  }

  return {
    name: name,
    description: description,
    type: getUnitType_(input.type)
  };
}


function assertUnitNameAvailable_(table, name, exceptUnitId) {
  const duplicate = table.rows.some(row =>
    String(row[table.indexes.UnitID] || "").trim() !== exceptUnitId &&
    String(row[table.indexes.Name] || "")
      .trim().toLowerCase() === name.toLowerCase()
  );

  if (duplicate) {
    throw apiError_("CONFLICT", "Tên đơn vị đã tồn tại.");
  }
}


/**
 * Mã đơn vị kế tiếp theo dạng DV001, DV002...
 */
function getNextUnitId_(table) {
  const maxNumber = table.rows.reduce((max, row) => {
    const match = String(row[table.indexes.UnitID] || "")
      .trim().match(/^DV(\d+)$/i);

    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);

  return "DV" + String(maxNumber + 1).padStart(3, "0");
}


/**
 * ADMIN tạo đơn vị hoặc phòng ban.
 */
function createUnit(input) {
  input = input || {};

  const data = validateUnitInput_(input);
  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    requireActiveAdmin_(input.actorUserId);

    const table = readTable_(CONFIG.SHEETS.UNITS, UNIT_HEADERS);

    assertUnitNameAvailable_(table, data.name, "");

    const unitId = getNextUnitId_(table);

    appendRecord_(table, {
      UnitID: unitId,
      Name: safeSheetText(data.name),
      Description: safeSheetText(data.description),
      Status: "ACTIVE",
      CreatedAt: new Date(),
      Type: data.type
    });

    return {
      success: true,
      message: "Tạo đơn vị thành công.",
      unitId: unitId
    };

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


/**
 * ADMIN cập nhật hoặc ngừng hoạt động đơn vị.
 */
function updateUnit(input) {
  input = input || {};

  const unitId = String(input.unitId || "").trim().toUpperCase();
  const status = String(input.status || "").trim().toUpperCase();
  const data = validateUnitInput_(input);

  if (!["ACTIVE", "INACTIVE"].includes(status)) {
    throw apiError_("INVALID_INPUT", "Trạng thái đơn vị không hợp lệ.");
  }

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    requireActiveAdmin_(input.actorUserId);

    const table = readTable_(CONFIG.SHEETS.UNITS, UNIT_HEADERS);

    const rowIndex = table.rows.findIndex(row =>
      unitId !== "" &&
      String(row[table.indexes.UnitID] || "").trim() === unitId
    );

    if (rowIndex === -1) {
      throw apiError_("NOT_FOUND", "Không tìm thấy đơn vị.");
    }

    assertUnitNameAvailable_(table, data.name, unitId);

    const typeChanged =
      getUnitType_(table.rows[rowIndex][table.indexes.Type]) !== data.type;

    if (status === "INACTIVE") {
      const mailboxes = readTable_(CONFIG.SHEETS.MAILBOXES, ["UnitID"]);

      const mailboxCount = mailboxes.rows.filter(row =>
        String(row[mailboxes.indexes.UnitID] || "").trim() === unitId
      ).length;

      if (mailboxCount > 0) {
        throw apiError_(
          "CONFLICT",
          "Đơn vị đang phụ trách " + mailboxCount +
          " hòm thư. Hãy gán hòm thư cho đơn vị khác trước."
        );
      }
    }

    // Không để góp ý đang xử lý bị kẹt ở đơn vị đã ngừng hoạt động
    // hoặc bị sai quy trình khi đổi loại đơn vị.
    if (status === "INACTIVE" || typeChanged) {
      const feedbacks = readTable_(
        CONFIG.SHEETS.FEEDBACKS,
        ["Status", "AssignedUnitID", "OwnerUnitID"]
      );

      const openCount = feedbacks.rows.filter(row =>
        (
          String(row[feedbacks.indexes.AssignedUnitID] || "")
            .trim() === unitId ||
          String(row[feedbacks.indexes.OwnerUnitID] || "")
            .trim() === unitId
        ) &&
        isOpenStatus_(row[feedbacks.indexes.Status])
      ).length;

      if (openCount > 0) {
        throw apiError_(
          "CONFLICT",
          "Đơn vị còn " + openCount +
          " góp ý chưa xử lý xong. Hãy xử lý hoặc chuyển sang đơn vị khác trước."
        );
      }
    }

    const rowNumber = rowIndex + 2;

    const updates = {
      Name: safeSheetText(data.name),
      Description: safeSheetText(data.description),
      Status: status,
      Type: data.type
    };

    Object.keys(updates).forEach(header => {
      table.sheet
        .getRange(rowNumber, table.indexes[header] + 1)
        .setValue(updates[header]);
    });

    return {
      success: true,
      message: "Cập nhật đơn vị thành công."
    };

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


/**
 * ADMIN gán tài khoản STAFF vào đơn vị.
 * unitId rỗng: bỏ gán, tài khoản chỉ còn quyền xem.
 */
function updateUserUnit(input) {
  input = input || {};

  const targetUserId = String(input.userId || "").trim();
  const unitId = String(input.unitId || "").trim().toUpperCase();

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    requireActiveAdmin_(input.actorUserId);

    const info = getUsersSheetInfo_();
    requireUserUnitColumn_(info);

    const rows = info.sheet.getDataRange().getValues().slice(1);

    const rowIndex = rows.findIndex(row =>
      targetUserId !== "" &&
      String(row[info.indexes.UserID] || "").trim() === targetUserId
    );

    if (rowIndex === -1) {
      throw apiError_("NOT_FOUND", "Không tìm thấy tài khoản.");
    }

    const role = String(rows[rowIndex][info.indexes.Role] || "")
      .trim().toUpperCase();

    if (role !== "STAFF") {
      throw apiError_(
        "CONFLICT",
        "Chỉ gán đơn vị cho tài khoản STAFF. ADMIN quản lý tất cả đơn vị."
      );
    }

    if (unitId) {
      requireActiveUnit_(unitId);
    }

    info.sheet
      .getRange(rowIndex + 2, info.indexes.UnitID + 1)
      .setValue(unitId);

    return {
      success: true,
      message: unitId
        ? "Đã gán đơn vị cho tài khoản."
        : "Đã bỏ gán đơn vị của tài khoản."
    };

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


/**
 * Đọc bảng Feedbacks và tìm góp ý. Gọi khi đang giữ khóa.
 */
function findFeedback_(feedbackId) {
  const table = readTable_(
    CONFIG.SHEETS.FEEDBACKS,
    ["FeedbackID", "MailboxID", "Status", "UpdatedAt"]
      .concat(FEEDBACK_UNIT_HEADERS)
  );

  const rowIndex = table.rows.findIndex(row =>
    String(row[table.indexes.FeedbackID] || "").trim() === feedbackId
  );

  if (rowIndex === -1) {
    throw apiError_("NOT_FOUND", "Không tìm thấy góp ý.");
  }

  const row = table.rows[rowIndex];
  const text = header => String(row[table.indexes[header]] || "").trim();

  return {
    table: table,
    rowIndex: rowIndex,
    status: text("Status").toUpperCase(),
    assignedUnitId: text("AssignedUnitID"),
    ownerUnitId: text("OwnerUnitID"),
    escalationState: getEscalationState_(text("EscalationState")),
    escalationCount: Number(row[table.indexes.EscalationCount]) || 0
  };
}


function requireOpenFeedback_(feedback) {
  if (!isOpenStatus_(feedback.status)) {
    throw apiError_(
      "CONFLICT",
      "Góp ý đã xử lý xong. Hãy chuyển về Đang xử lý trước."
    );
  }
}


function validateAssignmentInput_(input, noteRequiredMessage) {
  const feedbackId = String(input.feedbackId || "").trim();
  const note = String(input.note || "").trim();

  if (!feedbackId || feedbackId.length > 100) {
    throw apiError_("INVALID_INPUT", "Mã góp ý không hợp lệ.");
  }

  if (note.length > 1000) {
    throw apiError_(
      "INVALID_INPUT",
      "Ghi chú không được vượt quá 1000 ký tự."
    );
  }

  if (!note && noteRequiredMessage) {
    throw apiError_("INVALID_INPUT", noteRequiredMessage);
  }

  return {
    feedbackId: feedbackId,
    unitId: String(input.unitId || "").trim().toUpperCase(),
    note: note
  };
}


function addAssignmentHistory_(record) {
  appendRecord_(
    readTable_(CONFIG.SHEETS.ASSIGNMENT_HISTORY, ASSIGNMENT_HISTORY_HEADERS),
    Object.assign(
      { HistoryID: Utilities.getUuid(), CreatedAt: new Date() },
      record,
      { Note: safeSheetText(record.Note) }
    )
  );
}


/**
 * Khi hòm thư được gán đơn vị, các góp ý chưa phân công
 * của hòm thư đó tự về đơn vị. Gọi khi đang giữ khóa.
 */
function routeUnassignedFeedbacks_(mailboxId, unitId, actorUserId) {
  const table = readTable_(
    CONFIG.SHEETS.FEEDBACKS,
    ["FeedbackID", "MailboxID", "Status"].concat(FEEDBACK_UNIT_HEADERS)
  );

  const history = readTable_(
    CONFIG.SHEETS.ASSIGNMENT_HISTORY,
    ASSIGNMENT_HISTORY_HEADERS
  );

  const { MailboxID, Status, AssignedUnitID, OwnerUnitID, DueAt } =
    table.indexes;

  const now = new Date();
  const historyRows = [];

  table.rows.forEach(row => {
    if (
      String(row[MailboxID] || "").trim() !== mailboxId ||
      String(row[AssignedUnitID] || "").trim()
    ) {
      return;
    }

    row[AssignedUnitID] = unitId;
    row[OwnerUnitID] = unitId;

    if (isOpenStatus_(row[Status])) {
      row[DueAt] = addDays_(now, UNIT_DEADLINE_DAYS);
    }

    const record = {
      HistoryID: Utilities.getUuid(),
      FeedbackID: row[table.indexes.FeedbackID],
      ToUnitID: unitId,
      ChangedBy: actorUserId,
      CreatedAt: now,
      Action: "MAILBOX"
    };

    historyRows.push(
      history.headers.map(header => record[header] || "")
    );
  });

  if (historyRows.length === 0) return 0;

  history.sheet
    .getRange(
      history.sheet.getLastRow() + 1,
      1,
      historyRows.length,
      history.headers.length
    )
    .setValues(historyRows);

  writeColumns_(table, ["AssignedUnitID", "OwnerUnitID", "DueAt"]);

  return historyRows.length;
}


/**
 * ADMIN chuyển góp ý cho đơn vị hoặc phòng ban bất kỳ,
 * hoặc bỏ phân công (unitId rỗng).
 *
 * Quyết định của ADMIN kết thúc kiến nghị đang chờ.
 */
function assignFeedbackUnit(input) {
  const data = validateAssignmentInput_(input || {});
  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    const actor = requireActiveAdmin_(input.actorUserId);
    const feedback = findFeedback_(data.feedbackId);
    const unitId = data.unitId;

    if (
      unitId === feedback.assignedUnitId &&
      !["PENDING", "ADMIN_REVIEW"].includes(feedback.escalationState)
    ) {
      return {
        success: true,
        changed: false,
        message: "Góp ý đang ở đơn vị này."
      };
    }

    const unit = unitId ? requireActiveUnit_(unitId) : null;
    const isDepartment = Boolean(unit) && unit.type === "DEPARTMENT";
    const now = new Date();

    addAssignmentHistory_({
      FeedbackID: data.feedbackId,
      FromUnitID: feedback.assignedUnitId,
      ToUnitID: unitId,
      ChangedBy: actor.userId,
      Note: data.note,
      Action: "ASSIGN"
    });

    updateRecord_(feedback.table, feedback.rowIndex, {
      AssignedUnitID: unitId,
      // Phòng ban xử lý thay, đơn vị gốc vẫn theo dõi.
      OwnerUnitID: isDepartment
        ? feedback.ownerUnitId
        : unitId,
      EscalationState: isDepartment ? "ACCEPTED" : "",
      DueAt: addDays_(now, UNIT_DEADLINE_DAYS),
      UpdatedAt: now
    });

    return {
      success: true,
      changed: true,
      message: unit
        ? "Đã chuyển góp ý cho " + unit.name + "."
        : "Đã bỏ phân công góp ý."
    };

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


/**
 * Đơn vị kiến nghị góp ý vượt thẩm quyền lên phòng ban cấp trên.
 * Lần đầu đi thẳng tới phòng ban; từ lần thứ hai ADMIN quyết định.
 */
function escalateFeedback(input) {
  const data = validateAssignmentInput_(
    input || {},
    "Vui lòng nhập lý do kiến nghị."
  );

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    const actor = requireActiveFeedbackOperator_(input.actorUserId);
    const feedback = findFeedback_(data.feedbackId);

    if (!actor.unitId || actor.unitId !== feedback.assignedUnitId) {
      throw apiError_(
        "FORBIDDEN",
        "Chỉ đơn vị đang phụ trách góp ý mới được kiến nghị."
      );
    }

    if (!["", "RETURNED"].includes(feedback.escalationState)) {
      throw apiError_("CONFLICT", "Góp ý này đã được kiến nghị.");
    }

    requireOpenFeedback_(feedback);

    if (requireActiveUnit_(actor.unitId).type !== "UNIT") {
      throw apiError_(
        "CONFLICT",
        "Phòng ban cấp trên không thể kiến nghị tiếp."
      );
    }

    const department = requireActiveUnit_(data.unitId);

    if (department.type !== "DEPARTMENT") {
      throw apiError_(
        "INVALID_INPUT",
        "Chỉ được kiến nghị lên phòng ban cấp trên."
      );
    }

    const needsAdmin = feedback.escalationCount >= 1;
    const now = new Date();

    addAssignmentHistory_({
      FeedbackID: data.feedbackId,
      FromUnitID: actor.unitId,
      ToUnitID: data.unitId,
      ChangedBy: actor.userId,
      Note: data.note,
      Action: needsAdmin ? "ADMIN_REVIEW" : "ESCALATE"
    });

    if (feedback.status !== "IN_PROGRESS") {
      setInProgress_(feedback, data.feedbackId, actor.userId);
    }

    updateRecord_(feedback.table, feedback.rowIndex, {
      AssignedUnitID: needsAdmin ? actor.unitId : data.unitId,
      OwnerUnitID: actor.unitId,
      EscalationState: needsAdmin ? "ADMIN_REVIEW" : "PENDING",
      EscalationCount: feedback.escalationCount + 1,
      DueAt: addDays_(now, DEPARTMENT_DEADLINE_DAYS),
      UpdatedAt: now
    });

    return {
      success: true,
      message: needsAdmin
        ? "Đây là lần kiến nghị thứ " + (feedback.escalationCount + 1) +
          " nên ADMIN sẽ quyết định nơi xử lý."
        : "Đã gửi kiến nghị tới " + department.name + "."
    };

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


/**
 * Người gửi thấy "Đang xử lý" khi góp ý được kiến nghị.
 */
function setInProgress_(feedback, feedbackId, actorUserId) {
  const history = readTable_(
    CONFIG.SHEETS.STATUS_HISTORY,
    [
      "HistoryID",
      "FeedbackID",
      "OldStatus",
      "NewStatus",
      "ChangedBy",
      "Note",
      "CreatedAt"
    ]
  );

  appendRecord_(history, {
    HistoryID: Utilities.getUuid(),
    FeedbackID: feedbackId,
    OldStatus: feedback.status,
    NewStatus: "IN_PROGRESS",
    ChangedBy: actorUserId,
    Note: "Kiến nghị cấp trên",
    CreatedAt: new Date()
  });

  updateRecord_(feedback.table, feedback.rowIndex, {
    Status: "IN_PROGRESS"
  });
}


/**
 * Phòng ban trả lời kiến nghị.
 * decision: ACCEPT (tiếp nhận) hoặc RETURN (trả lại, cần ghi ý kiến).
 */
function respondEscalation(input) {
  input = input || {};

  const decision = String(input.decision || "").trim().toUpperCase();

  if (!["ACCEPT", "RETURN"].includes(decision)) {
    throw apiError_("INVALID_INPUT", "Lựa chọn không hợp lệ.");
  }

  const isReturn = decision === "RETURN";

  const data = validateAssignmentInput_(
    input,
    isReturn ? "Vui lòng nhập ý kiến chỉ đạo khi trả lại đơn vị." : ""
  );

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    const actor = requireActiveFeedbackOperator_(input.actorUserId);
    const feedback = findFeedback_(data.feedbackId);

    if (!actor.unitId || actor.unitId !== feedback.assignedUnitId) {
      throw apiError_(
        "FORBIDDEN",
        "Kiến nghị này không gửi tới phòng ban của bạn."
      );
    }

    if (feedback.escalationState !== "PENDING") {
      throw apiError_("CONFLICT", "Kiến nghị này đã được trả lời.");
    }

    requireOpenFeedback_(feedback);

    const owner = isReturn
      ? requireActiveUnit_(feedback.ownerUnitId)
      : null;

    const toUnitId = isReturn ? feedback.ownerUnitId : actor.unitId;
    const now = new Date();

    addAssignmentHistory_({
      FeedbackID: data.feedbackId,
      FromUnitID: actor.unitId,
      ToUnitID: toUnitId,
      ChangedBy: actor.userId,
      Note: data.note,
      Action: decision
    });

    updateRecord_(feedback.table, feedback.rowIndex, {
      AssignedUnitID: toUnitId,
      EscalationState: isReturn ? "RETURNED" : "ACCEPTED",
      DueAt: addDays_(now, UNIT_DEADLINE_DAYS),
      UpdatedAt: now
    });

    return {
      success: true,
      message: isReturn
        ? "Đã trả lại góp ý cho " + owner.name + "."
        : "Đã tiếp nhận góp ý."
    };

  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


/* =========================================================
 * CÀI ĐẶT
 *
 * Lưu trong Script Properties, không dùng Google Sheets.
 * ========================================================= */

const SETTINGS_KEY = "APP_SETTINGS";

const DEFAULT_SETTINGS = {
  orgName: "SƯ ĐOÀN 330",
  logoPath: "/branding/logo-su-doan-330.png",
  operatorName: "Tổ CNTT - Phòng Tham mưu",
  supportName: "Tổ CNTT",
  codePrefix: "SD330",
  // Hiện tên đơn vị phụ trách cho người chưa đăng nhập.
  showUnitPublic: true,
  // Bật thì STAFF chỉ đề nghị công khai, ADMIN duyệt mới hiện.
  requirePublishApproval: false
};


function getSettings_() {
  const stored = PropertiesService
    .getScriptProperties()
    .getProperty(SETTINGS_KEY);

  try {
    return Object.assign({}, DEFAULT_SETTINGS, JSON.parse(stored || "{}"));
  } catch (error) {
    console.error("Invalid " + SETTINGS_KEY + ":", error);

    return Object.assign({}, DEFAULT_SETTINGS);
  }
}


function getAdminSettings(input) {
  requireActiveAdmin_(input.actorUserId);

  return { success: true, settings: getSettings_() };
}


function updateSettings(input) {
  requireActiveAdmin_(input.actorUserId);

  const text = value => String(value || "").trim();
  const settings = {
    orgName: text(input.orgName),
    logoPath: text(input.logoPath),
    operatorName: text(input.operatorName),
    supportName: text(input.supportName),
    codePrefix: text(input.codePrefix).toUpperCase(),
    showUnitPublic: input.showUnitPublic,
    requirePublishApproval: input.requirePublishApproval
  };

  if (!settings.orgName || settings.orgName.length > 100) {
    throw apiError_("INVALID_INPUT", "Tên hiển thị phải có 1-100 ký tự.");
  }

  if (settings.operatorName.length > 200 || settings.supportName.length > 200) {
    throw apiError_(
      "INVALID_INPUT",
      "Đơn vị vận hành và hỗ trợ kỹ thuật không được vượt quá 200 ký tự."
    );
  }

  // Chỉ dùng ảnh có sẵn trong public/branding, không tải ảnh từ nơi khác.
  if (
    settings.logoPath &&
    !/^\/branding\/[\w.-]{1,100}$/.test(settings.logoPath)
  ) {
    throw apiError_(
      "INVALID_INPUT",
      "Logo phải là đường dẫn dạng /branding/ten-file.png hoặc để trống."
    );
  }

  if (!CODE_PREFIX_PATTERN.test(settings.codePrefix)) {
    throw apiError_(
      "INVALID_INPUT",
      "Tiền tố mã gồm 2-10 chữ cái không dấu hoặc chữ số."
    );
  }

  if (
    typeof settings.showUnitPublic !== "boolean" ||
    typeof settings.requirePublishApproval !== "boolean"
  ) {
    throw apiError_("INVALID_INPUT", "Cài đặt không hợp lệ.");
  }

  PropertiesService
    .getScriptProperties()
    .setProperty(SETTINGS_KEY, JSON.stringify(settings));

  return { success: true, message: "Đã lưu cài đặt." };
}


/* =========================================================
 * DUYỆT CÔNG KHAI
 *
 * Sheet PublicReview tách riêng, không đổi cấu trúc các sheet cũ. Mỗi dòng:
 *   STATE    PENDING, PUBLIC hoặc PRIVATE, kèm người và lúc quyết định
 *   CONTENT  bản công khai của góp ý; rỗng là dùng nguyên văn
 *   RESPONSE bản công khai của một phản hồi (ItemID = ResponseID)
 *
 * Cột IsPublic của Feedbacks vẫn quyết định góp ý có hiện ra ngoài hay không.
 * ========================================================= */

const PUBLIC_REVIEW_SHEET = "PublicReview";

const PUBLIC_REVIEW_HEADERS = [
  "FeedbackID",
  "Type",
  "ItemID",
  "Content",
  "UpdatedBy",
  "UpdatedAt"
];


/**
 * Chạy một lần trong trình soạn thảo Apps Script.
 * Chỉ thêm sheet PublicReview, không đụng tới các sheet khác.
 */
function setupPublicReview() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();

  if (spreadsheet.getSheetByName(PUBLIC_REVIEW_SHEET)) {
    console.log("Sheet " + PUBLIC_REVIEW_SHEET + " đã có, không thay đổi gì.");
    return;
  }

  const sheet = spreadsheet.insertSheet(PUBLIC_REVIEW_SHEET);

  sheet
    .getRange(1, 1, 1, PUBLIC_REVIEW_HEADERS.length)
    .setValues([PUBLIC_REVIEW_HEADERS]);

  console.log("Đã tạo sheet " + PUBLIC_REVIEW_SHEET + ".");
}


function throwReviewSetupRequired_() {
  throw apiError_(
    "SETUP_REQUIRED",
    "Chưa có sheet " + PUBLIC_REVIEW_SHEET + " để lưu việc duyệt công khai. " +
    "ADMIN hãy chạy hàm setupPublicReview trong Apps Script."
  );
}


function isTrue_(value) {
  return value === true ||
    String(value).trim().toUpperCase() === "TRUE";
}


/**
 * Trả về rỗng nếu chưa có sheet PublicReview: mọi góp ý dùng nguyên văn.
 */
function getPublicReview_() {
  const review = { states: {}, contents: {}, responses: {} };
  const sheet = SpreadsheetApp
    .getActiveSpreadsheet()
    .getSheetByName(PUBLIC_REVIEW_SHEET);

  if (!sheet || sheet.getLastRow() < 2) return review;

  const table = readTable_(PUBLIC_REVIEW_SHEET, PUBLIC_REVIEW_HEADERS);

  table.rows.forEach(row => {
    const text = header => String(row[table.indexes[header]] || "").trim();
    const feedbackId = text("FeedbackID");

    switch (text("Type")) {
      case "STATE":
        review.states[feedbackId] = text("Content");
        break;

      case "CONTENT":
        review.contents[feedbackId] = text("Content");
        break;

      case "RESPONSE":
        review.responses[text("ItemID")] = text("Content");
        break;
    }
  });

  return review;
}


/**
 * Cập nhật hoặc thêm các dòng của một góp ý. Gọi khi đang giữ khóa.
 * Trả false nếu chưa có sheet PublicReview.
 */
function savePublicReview_(feedbackId, records, actorUserId) {
  const sheet = SpreadsheetApp
    .getActiveSpreadsheet()
    .getSheetByName(PUBLIC_REVIEW_SHEET);

  if (!sheet) return false;

  const table = readTable_(PUBLIC_REVIEW_SHEET, PUBLIC_REVIEW_HEADERS);
  const now = new Date();
  let nextRow = sheet.getLastRow() + 1;

  records.forEach(record => {
    const itemId = record.itemId || "";
    const index = table.rows.findIndex(row =>
      String(row[table.indexes.FeedbackID] || "").trim() === feedbackId &&
      String(row[table.indexes.Type] || "").trim() === record.type &&
      String(row[table.indexes.ItemID] || "").trim() === itemId
    );
    const values = {
      FeedbackID: feedbackId,
      Type: record.type,
      ItemID: itemId,
      Content: safeSheetText(record.content),
      UpdatedBy: actorUserId,
      UpdatedAt: now
    };
    const rowNumber = index === -1 ? nextRow++ : index + 2;

    sheet
      .getRange(rowNumber, 1, 1, table.headers.length)
      .setValues([table.headers.map(header => values[header] ?? "")]);

    sheet
      .getRange(rowNumber, table.indexes.UpdatedAt + 1)
      .setNumberFormat("dd/MM/yyyy HH:mm:ss");
  });

  return true;
}


/**
 * PUBLIC: đang công khai. PENDING: chờ xem lại hoặc chờ duyệt.
 */
function getVisibility_(feedback, review) {
  if (isTrue_(feedback.IsPublic)) return "PUBLIC";

  return review.states[String(feedback.FeedbackID || "").trim()] === "PENDING"
    ? "PENDING"
    : "PRIVATE";
}


function readResponses_() {
  const table = readTable_(
    CONFIG.SHEETS.RESPONSES,
    ["ResponseID", "FeedbackID", "Content"]
  );

  return table.rows.map(row => ({
    responseId: String(row[table.indexes.ResponseID] || "").trim(),
    feedbackId: String(row[table.indexes.FeedbackID] || "").trim(),
    content: String(row[table.indexes.Content] || "")
  }));
}


/**
 * Bản công khai của các phản hồi, chỉ cho góp ý đang chờ duyệt.
 */
function getPendingResponses_(feedbacks, review) {
  const pending = {};

  feedbacks.forEach(feedback => {
    if (getVisibility_(feedback, review) === "PENDING") {
      pending[String(feedback.FeedbackID || "").trim()] = [];
    }
  });

  if (Object.keys(pending).length === 0) return pending;

  readResponses_().forEach(item => {
    if (pending[item.feedbackId]) {
      pending[item.feedbackId].push(
        review.responses[item.responseId] || item.content
      );
    }
  });

  return pending;
}


/**
 * Kiểm tra bản công khai do người duyệt gửi lên. Phải có đủ mọi phản hồi,
 * để không công khai nhầm phản hồi vừa được thêm trong lúc đang duyệt.
 */
function getPublicVersionRecords_(feedbackId, feedback, input, review) {
  function readText(value, label) {
    const text = String(value || "").trim();

    if (!text || text.length > 5000) {
      throw apiError_("INVALID_INPUT", label + " phải có 1-5000 ký tự.");
    }

    return text;
  }

  const reviewed = {};

  (Array.isArray(input.publicResponses) ? input.publicResponses : [])
    .forEach(item => {
      reviewed[String((item && item.responseId) || "")] =
        readText(item && item.content, "Phản hồi công khai");
    });

  const responses = readResponses_()
    .filter(item => item.feedbackId === feedbackId);

  if (
    responses.length !== Object.keys(reviewed).length ||
    responses.some(item => !reviewed[item.responseId])
  ) {
    throw apiError_(
      "CONFLICT",
      "Góp ý vừa có phản hồi mới. Hãy đóng bản xem trước và duyệt lại."
    );
  }

  const records = [];

  function add(type, itemId, original, value, stored) {
    const content = value === original.trim() ? "" : value;

    if (content !== (stored || "")) {
      records.push({
        type: type,
        itemId: itemId,
        content: content,
        // Bản đã sửa bắt buộc phải lưu được mới cho công khai.
        required: content !== ""
      });
    }
  }

  add(
    "CONTENT",
    "",
    String(feedback.Content || ""),
    readText(input.publicContent, "Nội dung công khai"),
    review.contents[feedbackId]
  );

  responses.forEach(item => {
    add(
      "RESPONSE",
      item.responseId,
      item.content,
      reviewed[item.responseId],
      review.responses[item.responseId]
    );
  });

  return records;
}


/* =========================================================
 * BÁO CÁO VÀ LĨNH VỰC
 *
 * Lĩnh vực của góp ý lưu ở sheet FeedbackTopics, tách riêng để không đổi cấu
 * trúc các sheet cũ. Danh sách lĩnh vực do ADMIN sửa lưu trong Script
 * Properties; chưa sửa lần nào thì dùng danh sách mặc định trong Next.js.
 * ========================================================= */

const TOPICS_KEY = "FEEDBACK_TOPICS";
const TOPIC_ID_PATTERN = /^[a-z0-9-]{1,40}$/;
const FEEDBACK_TOPICS_SHEET = "FeedbackTopics";

const FEEDBACK_TOPICS_HEADERS = [
  "FeedbackID",
  "TopicID",
  "UpdatedBy",
  "UpdatedAt"
];


/**
 * Chạy một lần trong trình soạn thảo Apps Script.
 * Chỉ thêm sheet FeedbackTopics, không đụng tới các sheet khác.
 */
function setupFeedbackTopics() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();

  if (spreadsheet.getSheetByName(FEEDBACK_TOPICS_SHEET)) {
    console.log("Sheet " + FEEDBACK_TOPICS_SHEET + " đã có, không thay đổi gì.");
    return;
  }

  spreadsheet
    .insertSheet(FEEDBACK_TOPICS_SHEET)
    .getRange(1, 1, 1, FEEDBACK_TOPICS_HEADERS.length)
    .setValues([FEEDBACK_TOPICS_HEADERS]);

  console.log("Đã tạo sheet " + FEEDBACK_TOPICS_SHEET + ".");
}


/** Danh sách lĩnh vực ADMIN đã sửa; null nếu đang dùng mặc định. */
function getTopics_() {
  const stored = PropertiesService
    .getScriptProperties()
    .getProperty(TOPICS_KEY);

  try {
    return stored ? JSON.parse(stored) : null;
  } catch (error) {
    console.error("Invalid " + TOPICS_KEY + ":", error);

    return null;
  }
}


function updateTopics(input) {
  requireActiveAdmin_(input.actorUserId);

  const text = value => String(value || "").trim();
  const topics = (Array.isArray(input.topics) ? input.topics : [])
    .map(item => ({
      id: text(item && item.id),
      group: text(item && item.group),
      name: text(item && item.name),
      keywords: text(item && item.keywords),
      active: Boolean(item && item.active)
    }));
  const ids = new Set(topics.map(item => item.id));

  if (
    topics.length < 1 ||
    topics.length > 40 ||
    ids.size !== topics.length ||
    topics.some(item =>
      !TOPIC_ID_PATTERN.test(item.id) ||
      !item.group || item.group.length > 60 ||
      !item.name || item.name.length > 60 ||
      item.keywords.length > 500
    )
  ) {
    throw apiError_(
      "INVALID_INPUT",
      "Mỗi lĩnh vực cần tên và nhóm, tối đa 60 ký tự; từ khóa tối đa 500 ký tự."
    );
  }

  const value = JSON.stringify(topics);

  // Script Properties chỉ nhận tối đa 9 KB cho mỗi giá trị.
  if (Utilities.newBlob(value).getBytes().length > 9000) {
    throw apiError_(
      "INVALID_INPUT",
      "Danh sách lĩnh vực quá dài. Hãy bớt từ khóa."
    );
  }

  PropertiesService.getScriptProperties().setProperty(TOPICS_KEY, value);

  return { success: true, message: "Đã lưu danh sách lĩnh vực." };
}


/** FeedbackID -> TopicID. Rỗng nếu chưa có sheet FeedbackTopics. */
function getFeedbackTopics_() {
  const map = {};
  const sheet = SpreadsheetApp
    .getActiveSpreadsheet()
    .getSheetByName(FEEDBACK_TOPICS_SHEET);

  if (!sheet || sheet.getLastRow() < 2) return map;

  const table = readTable_(FEEDBACK_TOPICS_SHEET, FEEDBACK_TOPICS_HEADERS);

  table.rows.forEach(row => {
    map[String(row[table.indexes.FeedbackID] || "").trim()] =
      String(row[table.indexes.TopicID] || "").trim();
  });

  return map;
}


/** Xác nhận lĩnh vực cho một hoặc nhiều góp ý. */
function setFeedbackTopics(input) {
  const items = (Array.isArray(input.items) ? input.items : []).map(item => ({
    feedbackId: String((item && item.feedbackId) || "").trim(),
    topicId: String((item && item.topicId) || "").trim()
  }));

  if (
    items.length < 1 ||
    items.length > 200 ||
    items.some(item =>
      !item.feedbackId || !TOPIC_ID_PATTERN.test(item.topicId)
    )
  ) {
    throw apiError_("INVALID_INPUT", "Danh sách lĩnh vực không hợp lệ.");
  }

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);

    const actor = requireActiveFeedbackOperator_(input.actorUserId);
    const feedbacks = readTable_(
      CONFIG.SHEETS.FEEDBACKS,
      ["FeedbackID", "AssignedUnitID", "EscalationState"]
    );
    const rowById = {};

    feedbacks.rows.forEach(row => {
      rowById[String(row[feedbacks.indexes.FeedbackID] || "").trim()] = row;
    });

    // Kiểm tra hết rồi mới ghi, không ghi dở dang.
    items.forEach(item => {
      const row = rowById[item.feedbackId];

      if (!row) throw apiError_("NOT_FOUND", "Không tìm thấy góp ý.");

      requireFeedbackProcessor_(
        actor,
        row[feedbacks.indexes.AssignedUnitID],
        row[feedbacks.indexes.EscalationState]
      );
    });

    const sheet = SpreadsheetApp
      .getActiveSpreadsheet()
      .getSheetByName(FEEDBACK_TOPICS_SHEET);

    if (!sheet) {
      throw apiError_(
        "SETUP_REQUIRED",
        "Chưa có sheet " + FEEDBACK_TOPICS_SHEET + " để lưu lĩnh vực. " +
        "ADMIN hãy chạy hàm setupFeedbackTopics trong Apps Script."
      );
    }

    const table = readTable_(FEEDBACK_TOPICS_SHEET, FEEDBACK_TOPICS_HEADERS);
    const rowNumbers = {};
    const now = new Date();
    let nextRow = sheet.getLastRow() + 1;

    table.rows.forEach((row, index) => {
      rowNumbers[String(row[table.indexes.FeedbackID] || "").trim()] = index + 2;
    });

    items.forEach(item => {
      const values = {
        FeedbackID: item.feedbackId,
        TopicID: item.topicId,
        UpdatedBy: actor.userId,
        UpdatedAt: now
      };

      rowNumbers[item.feedbackId] = rowNumbers[item.feedbackId] || nextRow++;

      sheet
        .getRange(rowNumbers[item.feedbackId], 1, 1, table.headers.length)
        .setValues([table.headers.map(header => values[header] ?? "")]);
    });

    return {
      success: true,
      message: items.length > 1
        ? "Đã xác nhận lĩnh vực cho " + items.length + " góp ý."
        : "Đã lưu lĩnh vực."
    };
  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}


/**
 * Dữ liệu để Next.js tính báo cáo. STAFF chỉ nhận góp ý của đơn vị mình.
 * Không trả thông tin người gửi. Nội dung chỉ kèm theo góp ý nhận trong kỳ
 * hoặc chưa xử lý xong khi hết kỳ.
 */
function getReportData(input) {
  const actor = requireActiveFeedbackOperator_(input.actorUserId);
  const from = new Date(input.from);
  const to = new Date(input.to);

  if (isNaN(from.getTime()) || isNaN(to.getTime()) || from >= to) {
    throw apiError_("INVALID_INPUT", "Khoảng thời gian không hợp lệ.");
  }

  const unitId = actor.role === "ADMIN"
    ? String(input.unitId || "").trim()
    : actor.unitId;

  if (actor.role !== "ADMIN" && !unitId) {
    throw apiError_(
      "FORBIDDEN",
      "Tài khoản của bạn chưa được gán đơn vị. Vui lòng liên hệ ADMIN."
    );
  }

  function readObjects(sheetName, headers) {
    const table = readTable_(sheetName, headers);

    return table.rows.map(row => {
      const item = {};

      table.headers.forEach((header, index) => {
        item[header] = row[index];
      });

      return item;
    });
  }

  function text(value) {
    return String(value || "").trim();
  }

  function toDate(value) {
    if (!value) return null;

    const date = value instanceof Date ? value : new Date(value);

    return isNaN(date.getTime()) ? null : date;
  }

  const iso = date => (date ? date.toISOString() : null);

  // Lần gần nhất góp ý chuyển sang trạng thái đã xong.
  const closedDates = {};

  readObjects(
    CONFIG.SHEETS.STATUS_HISTORY,
    ["FeedbackID", "NewStatus", "CreatedAt"]
  ).forEach(item => {
    const date = toDate(item.CreatedAt);
    const status = text(item.NewStatus).toUpperCase();

    if (!date || isOpenStatus_(status)) return;

    const key = text(item.FeedbackID) + "|" + status;

    if (!closedDates[key] || date > closedDates[key]) closedDates[key] = date;
  });

  const responses = {};

  readResponses_().forEach(item => {
    const entry = responses[item.feedbackId] ||
      (responses[item.feedbackId] = { count: 0, last: "" });

    entry.count++;
    entry.last = item.content;
  });

  const topics = getFeedbackTopics_();
  const visibleIds = new Set();
  const items = [];

  readObjects(
    CONFIG.SHEETS.FEEDBACKS,
    ["FeedbackID", "MailboxID", "Content", "Status", "CreatedAt"]
      .concat(FEEDBACK_UNIT_HEADERS)
  ).forEach(item => {
    const feedbackId = text(item.FeedbackID);
    const createdAt = toDate(item.CreatedAt);

    if (
      !feedbackId ||
      !createdAt ||
      (unitId && text(item.AssignedUnitID) !== unitId)
    ) {
      return;
    }

    visibleIds.add(feedbackId);

    const status = text(item.Status).toUpperCase();
    const closedAt = isOpenStatus_(status)
      ? null
      : closedDates[feedbackId + "|" + status] ||
        toDate(item.RespondedAt) ||
        toDate(item.UpdatedAt) ||
        createdAt;
    const hasContent = createdAt < to &&
      (createdAt >= from || !closedAt || closedAt >= to);
    const response = responses[feedbackId];

    items.push({
      feedbackId: feedbackId,
      mailboxId: text(item.MailboxID),
      unitId: text(item.AssignedUnitID),
      status: status,
      isPublic: isFeedbackPublic_(status, item.IsPublic),
      createdAt: iso(createdAt),
      closedAt: iso(closedAt),
      dueAt: iso(toDate(item.DueAt)),
      topicId: topics[feedbackId] || null,
      responseCount: response ? response.count : 0,
      content: hasContent ? String(item.Content || "") : "",
      response: hasContent && response ? response.last : "",
      canProcess: canProcessFeedback_(
        actor,
        item.AssignedUnitID,
        item.EscalationState
      )
    });
  });

  const escalations = readObjects(
    CONFIG.SHEETS.ASSIGNMENT_HISTORY,
    ["FeedbackID", "Action", "CreatedAt"]
  )
    .filter(item => {
      const date = toDate(item.CreatedAt);

      return date && date >= from && date < to &&
        visibleIds.has(text(item.FeedbackID));
    })
    .map(item => text(item.Action));

  const unitMap = getUnitMap_();

  return {
    success: true,
    generatedAt: new Date().toISOString(),
    viewer: {
      role: actor.role,
      unitName: getUnitName_(unitMap, actor.unitId)
    },
    unitName: getUnitName_(unitMap, unitId),
    topics: getTopics_(),
    units: Object.keys(unitMap).map(id => ({
      unitId: id,
      name: unitMap[id].name
    })),
    mailboxes: readObjects(CONFIG.SHEETS.MAILBOXES, ["MailboxID", "Name"])
      .map(item => ({
        mailboxId: text(item.MailboxID),
        name: text(item.Name)
      })),
    escalations: escalations,
    items: items
  };
}
