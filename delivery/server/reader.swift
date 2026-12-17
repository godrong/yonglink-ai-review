// 本机识别：用 macOS 自带的文字识别读图片和 PDF，不联网。
// 用法：reader 文件路径 [text]，输出 JSON。带 text 时 PDF 优先取自带的文字
import AppKit
import Foundation
import PDFKit
import Vision

let path = CommandLine.arguments[1]
let textFirst = CommandLine.arguments.count > 2
var pages: [[String: Any]] = []

// 偶尔会认成繁体或异体字，比如把"药"认成"葯"，统一成简体，否则和标准对不上
func simplify(_ s: String) -> String {
  (s.applyingTransform(StringTransform("Traditional-Simplified"), reverse: false) ?? s)
    .replacingOccurrences(of: "葯", with: "药")
}

// 小图里单独的数字和单位容易漏，先放大
func enlarge(_ image: CGImage) -> CGImage {
  let k = min(3, 2600 / Double(max(image.width, image.height)))
  let w = Int(Double(image.width) * k), h = Int(Double(image.height) * k)
  guard k > 1.2,
    let c = CGContext(
      data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
      space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
  else { return image }
  c.interpolationQuality = .high
  c.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
  return c.makeImage() ?? image
}

// 找红章：缩小后把红色的格子连成片，返回最大一片占整张图的面积
func redArea(_ image: CGImage) -> Double {
  let w = 480, h = max(1, 480 * image.height / image.width), cell = 8
  var px = [UInt8](repeating: 255, count: w * h * 4)
  guard
    let c = CGContext(
      data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
      space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
  else { return 0 }
  c.interpolationQuality = .medium
  c.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
  let cols = w / cell, rows = h / cell
  var red = [Bool](repeating: false, count: cols * rows)
  for y in 0..<rows {
    for x in 0..<cols {
      var n = 0
      for j in 0..<cell {
        for i in 0..<cell {
          let k = ((y * cell + j) * w + x * cell + i) * 4
          let r = Int(px[k]), g = Int(px[k + 1]), b = Int(px[k + 2])
          if r > 110 && r - g > 45 && r - b > 35 { n += 1 }
        }
      }
      red[y * cols + x] = n >= 4 && n < cell * cell  // 全红的是底色，不是章
    }
  }
  var best = 0
  for start in 0..<red.count where red[start] {
    var size = 0
    var todo = [start]
    red[start] = false
    while let at = todo.popLast() {
      size += 1
      for dy in -1...1 {
        for dx in -1...1 {
          let x = at % cols + dx, y = at / cols + dy
          if x >= 0, y >= 0, x < cols, y < rows, red[y * cols + x] {
            red[y * cols + x] = false
            todo.append(y * cols + x)
          }
        }
      }
    }
    best = max(best, size)
  }
  return Double(best) / Double(max(1, red.count))
}

func scan(_ original: CGImage) throws -> [String: Any] {
  let image = enlarge(original)
  let req = VNRecognizeTextRequest()
  req.recognitionLevel = .accurate
  req.recognitionLanguages = ["zh-Hans", "en-US"]
  req.minimumTextHeight = 0.008  // 默认会漏掉单独的小字，比如单位
  req.usesLanguageCorrection = false  // 编号和数字不能被"纠正"
  try VNImageRequestHandler(cgImage: image).perform([req])
  let boxes = (req.results ?? []).map { o -> [String: Any] in
    let b = o.boundingBox
    return [
      "x": b.minX, "y": 1 - b.maxY, "w": b.width, "h": b.height,
      "t": simplify(o.topCandidates(1).first?.string ?? ""),
      "c": Double(o.topCandidates(1).first?.confidence ?? 0),
    ]
  }
  return [
    "boxes": boxes, "ratio": Double(image.width) / Double(image.height), "red": redArea(original),
  ]
}

if let pdf = path.lowercased().hasSuffix(".pdf") ? PDFDocument(url: URL(fileURLWithPath: path)) : nil {
  for i in 0..<min(pdf.pageCount, 60) {
    guard let page = pdf.page(at: i) else { continue }
    if textFirst, let s = page.string, s.count > 20 {
      pages.append(["text": s])
      continue
    }
    let size = page.bounds(for: .mediaBox).size
    let img = page.thumbnail(of: NSSize(width: size.width * 2.5, height: size.height * 2.5), for: .mediaBox)
    if let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) { pages.append(try scan(cg)) }
  }
} else if let img = NSImage(contentsOfFile: path), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) {
  pages.append(try scan(cg))
} else {
  exit(2)
}
print(String(data: try JSONSerialization.data(withJSONObject: pages), encoding: .utf8)!)
