#target illustrator
/* 作者：二百七 | Copyright (c) 2026 二百七 | SPDX-License-Identifier: MIT */
/* 保持中立：按当前文档的对象注释查找正文、印刷说明和页脚 Logo。 */
(function () {
    var NOTES = ["Neutral-Body", "Neutral-Notice", "Neutral-Logo"];
    var LEGACY_NOTES = ["保持中立-正文", "保持中立-说明", "保持中立-Logo"];
    var LABELS = ["段落正文", "印刷说明", "底部 Logo"];
    var EPS = 0.005;
    var batch = $.global.YOUKAI_BATCH === true;
    var yDirection = 1;

    function isText(item) {
        return item && (item.typename === "TextFrame" || item.typename === "TextFrameItem");
    }

    function isAreaText(item) {
        return isText(item) && item.kind === TextType.AREATEXT;
    }

    function sameItem(a, b) {
        return a == b || (a && b && a.uuid && a.uuid === b.uuid);
    }

    function isInside(item, ancestor) {
        for (var parent = item.parent; parent && parent.typename !== "Document"; parent = parent.parent) {
            if (sameItem(parent, ancestor)) return true;
        }
        return false;
    }

    function withoutWhitespace(value) {
        return String(value).replace(/[\s\u0003\u00AD\u200B\u3000]/g, "");
    }

    function bounds(item) {
        var raw = item.visibleBounds;
        if (!raw || raw.length !== 4 || !isFinite(raw[0]) || !isFinite(raw[1]) ||
                !isFinite(raw[2]) || !isFinite(raw[3])) throw new Error("无法读取对象的可见边界。");
        var result = { left: raw[0], top: raw[1] * yDirection, right: raw[2], bottom: raw[3] * yDirection };
        if (result.right <= result.left || result.top <= result.bottom) throw new Error("测量对象的可见边界为空。");
        return result;
    }

    function textBounds(frame, label) {
        if (frame.orientation !== TextOrientation.HORIZONTAL || (frame.story && frame.story.textFrames.length > 1) ||
                (frame.kind !== TextType.POINTTEXT && !isAreaText(frame))) {
            throw new Error(label + "须为横排且未串接的点文字或区域文字。");
        }
        var visible = "";
        for (var i = 0; i < frame.lines.length; i++) visible += frame.lines[i].contents;
        if (!withoutWhitespace(visible)) throw new Error(label + "没有可见文字。");
        if (withoutWhitespace(visible) !== withoutWhitespace(frame.contents)) {
            throw new Error(label + "有内容未显示，请扩大文本框后重试。");
        }

        // 保留排版和字体，只对临时副本转曲，读取字形外框。
        var holder = frame.parent.groupItems.add();
        try {
            var copy = frame.duplicate(holder, ElementPlacement.PLACEATEND);
            if (copy && copy.typename === "TextRange") copy = copy.parent;
            if (!isText(copy) || !sameItem(copy.parent, holder)) throw new Error("无法建立文字测量副本。");
            return bounds(copy.createOutline());
        } finally {
            holder.remove();
        }
    }

    function findObjectsByNote(doc) {
        var matches = [null, null, null];
        var items = doc.pageItems;
        for (var i = 0; i < items.length; i++) {
            var item = items[i];
            var note = String(item.note || "").replace(/^\s+|\s+$/g, "");
            // 「集体注释」把对象名和序号放在完整路径的最后一段。
            var lastPart = note.substring(note.lastIndexOf("/") + 1).replace(/\d+$/, "");
            for (var j = 0; j < NOTES.length; j++) {
                if (lastPart !== NOTES[j] && lastPart !== LEGACY_NOTES[j]) continue;
                if (matches[j] && !sameItem(matches[j], item)) {
                    throw new Error("注释「" + NOTES[j] + "」匹配到多个对象，请在当前文件中只给一项使用该注释。");
                }
                matches[j] = item;
                break;
            }
        }
        var missing = [];
        for (i = 0; i < NOTES.length; i++) {
            if (!matches[i]) missing.push(NOTES[i]);
        }
        if (missing.length) throw new Error("当前文件找不到以下对象注释：" + missing.join("、") + "。请在属性面板中填写。");
        return matches;
    }

    function center(items) {
        var paragraph = items[0], legend = items[1], logo = items[2];
        if (!isAreaText(paragraph)) throw new Error("段落正文须为可编辑的区域文字。");
        if (!isText(legend) && legend.typename !== "GroupItem") {
            throw new Error("请把「" + NOTES[1] + "」填在整行印刷说明的文字对象或转曲编组上。");
        }
        for (var i = 0; i < items.length; i++) {
            if (typeof items[i].translate !== "function" || items[i].guides === true) {
                throw new Error(LABELS[i] + "须为画板上的独立对象。");
            }
            for (var j = i + 1; j < items.length; j++) {
                if (sameItem(items[i], items[j]) || isInside(items[i], items[j]) || isInside(items[j], items[i])) {
                    throw new Error("请将三条注释填在三个独立对象上，避免同时标记外层编组和组内对象。");
                }
            }
        }
        if (paragraph.editable === false || legend.editable === false) {
            throw new Error("请显示并解锁段落正文和印刷说明及其父级。");
        }
        app.redraw();
        var body = textBounds(paragraph, LABELS[0]);
        var line = isText(legend) ? textBounds(legend, LABELS[1]) : bounds(legend);
        var footer = bounds(logo);
        var gap = body.bottom - footer.top - (line.top - line.bottom);
        if (gap < -EPS) throw new Error("正文与 Logo 之间放不下整行印刷说明，请先留出足够空间。");

        // 以字形底边和页脚顶边为准，平分扣除说明字高后的净空。
        var deltaY = ((body.bottom + footer.top) - (line.top + line.bottom)) / 2 * yDirection;
        if (Math.abs(deltaY) <= EPS) return;
        var position = legend.position;
        try {
            legend.translate(0, deltaY);
            var actual = legend.position;
            if (Math.abs(actual[0] - position[0]) > EPS || Math.abs(actual[1] - position[1] - deltaY) > EPS) {
                throw new Error("Illustrator 未将印刷说明移动到计算的位置。");
            }
        } catch (error) {
            legend.position = position;
            throw error;
        }
    }

    try {
        if (!app.documents.length) throw new Error("请先打开 Illustrator 卡片模板。");
        var doc = app.activeDocument;
        var beforeCoordinates = app.coordinateSystem;
        try {
            app.coordinateSystem = CoordinateSystem.DOCUMENTCOORDINATESYSTEM;
            var artboard = doc.artboards[doc.artboards.getActiveArtboardIndex()].artboardRect;
            yDirection = artboard[1] > artboard[3] ? 1 : -1;
            center(findObjectsByNote(doc));
        } finally {
            app.coordinateSystem = beforeCoordinates;
        }
    } catch (error) {
        var message = "保持中立：" + (error.message || String(error));
        if (batch) throw new Error(message);
        alert(message);
    }
}());
