# Sổ Tính

Ứng dụng tính tiền tin nhắn và tự dò kết quả xổ số miền Trung, miền Bắc.

## Chạy web

Cần Python 3.10 trở lên, không cần cài thư viện:

```powershell
python server.py
```

Mở **http://127.0.0.1:5173/**. Có thể chọn cổng khác bằng `python server.py --port 5174`.

Phải dùng `server.py` cho tính năng lấy kết quả. Mở trực tiếp HTML hoặc chạy `python -m http.server` vẫn dùng được phần tính tiền và nhập trúng tay, nhưng không có API kết quả.

## Tự dò trúng

- Chọn miền ở đầu trang và ngày mở thưởng. Miền Trung tự chọn đúng một đài theo ngày: thứ 2 Phú Yên, thứ 3 Đắk Lắk, thứ 4 Khánh Hòa, thứ 5 Bình Định, thứ 6 Gia Lai, thứ 7 Quảng Ngãi, chủ nhật Khánh Hòa. API bỏ kết quả các đài khác và giao diện không hiển thị nút chọn đài dư. Miền Bắc có một bảng chung.
- Bật **Tự cập nhật mỗi phút**, nhập tin nhắn, bấm **Tính Toán**. Khi đủ kết quả, các ô trúng tự điền và tổng tiền tự cập nhật. Web kiểm tra lại mỗi phút trong lúc trang đang mở.
- Theo giờ Việt Nam, **miền Trung từ 17:15**, **miền Bắc từ 18:15** mới được chọn ngày hôm nay. Trước giờ đó, lịch chỉ cho chọn đến hôm qua và mặc định mở ngày gần nhất được phép. Vẫn dò được các ngày cũ. Đến đúng giờ, hôm nay tự được mở chọn, không cần tải lại trang; nếu đang theo dõi ngày gần nhất, web tự chuyển sang hôm nay. Nếu đã chọn một ngày cũ khác, web giữ ngày đó. API cũng khóa hôm nay trước mốc giờ, không lấy cả dữ liệu cache hoặc dữ liệu nguồn về sớm.
- Ngày luôn hiển thị và được nhập theo **ngày/tháng/năm**. Danh sách đài là lịch mở thưởng, không có nghĩa đã có kết quả. Khi chưa có đủ giải, nút dò bị khóa; **Kiểm tra cập nhật** chỉ kiểm tra lại nguồn, không tạo số trúng.
- Nguồn: [RSS Xổ Số Đại Phát](https://xosodaiphat.com/rss.html), hỗ trợ 7 kỳ gần nhất. Giao diện hiển thị ngày, đài, nguồn, thời gian lấy và bảng kết quả để đối chiếu. Chưa có kết quả, thiếu giải, thiếu đài hoặc mất kết nối đều không được coi là thua; không lấy kết quả hôm qua thay cho hôm nay.
- Chỉ lấy dữ liệu kết quả công khai từ nguồn. Nội dung tin nhắn và số tiền được xử lý tại trình duyệt, không gửi đến nguồn xổ số hay API.
- Các ô sửa tay (kể cả số 0) được giữ khi tính lại, cập nhật nguồn hoặc đổi miền. **Dò lại toàn bộ** thay tất cả bằng kết quả tự dò. **Bỏ trúng** xóa trúng và tắt tự dò. **Xóa Dữ Liệu** xóa tin nhắn cùng toàn bộ trúng, kể cả khi yêu cầu lấy kết quả đang chạy.

### Quy tắc đối chiếu

Luôn dò số cuối dãy: `53046` đối chiếu `46` khi dò 2 số và `046` khi dò 3 chân. Đầu và Đuôi dùng hai tập giải riêng:

| Mục | Miền Trung | Miền Bắc |
| --- | --- | --- |
| Đầu | 2 số cuối giải 8 | 2 số cuối của bốn số giải 7 |
| Đuôi | 2 số cuối giải đặc biệt | 2 số cuối giải đặc biệt |
| Lô | Đếm lượt 2 số cuối ở tất cả giải | Đếm lượt 2 số cuối ở tất cả giải |
| 3 chân | Đếm lượt 3 số cuối, giữ số 0 đầu | Đếm lượt 3 số cuối, giữ số 0 đầu |
| Đá | Các số của cặp cùng xuất hiện trong một đài thì trúng 1 lần | Các số của cặp cùng xuất hiện thì trúng 1 lần |

Đá không nhân theo lượt lặp; không ghép số giữa hai đài. Cặp lặp cùng số cần ít nhất hai lượt xuất hiện. Chỉ dùng kết quả của đài được quy định cho ngày đang dò. Các mục 3 chân có hơn 3 chữ số được để nhập tay và có thông báo.

Lịch đài miền Trung trong `CENTRAL_STATIONS` của `server.py` quy định đài duy nhất được trả về và tự chọn theo ngày. Khi đài này có đủ giải, có thể dò ngay mà không phải chờ đài khác.

## Đá và Chéo

- `45-54 đá 10`: một dòng 20 điểm tiền xác/trả cái, tiền trúng vẫn tính 10 điểm (Miền Trung 5.000.000, Miền Bắc 6.000.000).
- `45-54-65 chéo 10` (hoặc `cheo 10`): tách ba cặp `45-54`, `54-65`, `45-65` và một dòng Chéo 3. Bảng Chéo 3 luôn thu 60 điểm tiền xác/trả cái từ đầu; ba dòng cặp không thu thêm ở bảng Đá.
- Nếu chỉ trúng một cặp, tiền trúng tính 10 điểm ở bảng Đá. Nếu cả ba số cùng xuất hiện trong kết quả của một đài, chỉ tính 30 điểm trúng ở bảng Chéo (Miền Trung 15.000.000, Miền Bắc 18.000.000), không cộng lại ba cặp đá. Không nhân tiền trúng theo số lượt lặp của các số.
- `15-51-20-02 chéo 2`: bảng Chéo 4 riêng thu 24 điểm xác/trả cái. Sáu cặp Đá và bốn bộ ba Chéo 3 xuất hiện trong chi tiết để nhập trúng, không thu thêm xác. Miền Trung: xác 24 × 13.500 = 324.000, trả cái 24 × 12.000 = 288.000. Miền Bắc: xác 24 × 23.000 = 552.000, trả cái 24 × 20.000 = 480.000.
- Chéo 4 trúng 2 số được 2 điểm ở Đá; trúng 3 số được 6 điểm ở Chéo 3 và tắt Đá cùng bộ; đủ 4 số được 8 điểm ở Chéo 4 và tắt cả Chéo 3, Đá cùng bộ. Tổng quát với điểm nhập N: xác 12N, trúng 2/3/4 số được N/3N/4N điểm. Mỗi điểm trúng: Miền Trung 500.000, Miền Bắc 600.000. Ví dụ trên trả lần lượt 1.000.000 / 3.000.000 / 4.000.000 ở miền Trung, 1.200.000 / 3.600.000 / 4.800.000 ở miền Bắc. Mỗi trường hợp tính riêng, không cộng dồn. Chỉ ghép số trong cùng một đài, không nhân theo số lượt lặp.
- Nhập trúng tay ở dòng Chéo hoặc chọn đủ các cặp (ba cặp với chéo 3, sáu cặp với chéo 4) cũng chỉ tính Chéo một lần. Các dòng đá nhập riêng vẫn độc lập. Điểm quy đổi và điểm trúng được ghi riêng trong chi tiết.
- Chéo nhận 3 hoặc 4 số khác nhau, mỗi số hai chữ số. Nhóm thiếu số, thừa số, lặp số, số dài hoặc vượt giới hạn sẽ có cảnh báo.
- Từ khóa nhận lỗi dấu và một số lỗi gõ phổ biến: `chéoo`, `chéu`, `cheeo`, `đáa`, `lôo`, `đầu đui`. Bộ nhận dạng chỉ sửa từ khóa đã biết; giữ nguyên số đánh và số điểm, không đoán từ lạ.
- Bảng kết quả theo miền có 7 cột: loại, điểm, tiền xác, tiền trả cho cái, tiền lời, tiền trúng và kết quả (Trúng − Trả cái), cùng hàng tổng cộng. Khi đang chờ kết quả, tiền trúng chưa xác định và kết quả hiển thị dấu —.
- Các ô chi tiết theo thể loại nằm trong một khung thu gọn; bấm mũi tên để mở hoặc đóng. Trạng thái mở được giữ khi tính lại và cập nhật số trúng.
- Trên điện thoại, bảng kết quả cuộn ngang trong khung và giữ cột loại khi cuộn; chi tiết theo thể loại và bảng tổng hai miền chuyển thành một cột, không làm tràn chiều rộng trang.

## Dãy số DEN / KEO

- `30 DEN 79 DD 10N`, `30 KEO 79 DD 10N` hoặc `30den79dd10n`: mở dãy 30 đến 79, gồm cả hai đầu (50 số). Mỗi số nhận đầu 10 nghìn và đuôi 10 nghìn.
- Nhận `den`, `đến`, `keo`, `kéo`, `keo den`, `kéo đến`, không phân biệt hoa/thường; có thể viết liền.
- Chỉ mở dãy tăng dần từ 00 đến 99. `0 den 9 lo 2` tạo 00, 01, …, 09, mỗi số lô 2 điểm. Giữ số 0 đầu; không tự đảo dãy ngược hoặc vòng qua 99.
- `30 den 39 lo 2 dd 10` dùng chung dãy cho cả lô và đầu đuôi. Các số trùng trong danh sách hoặc lần nhập riêng vẫn được cộng tiền riêng.
- `N/n` sau giá trị đầu đuôi, đầu hoặc đuôi là nghìn, tương đương đơn vị nhập hiện tại: `DD 10N` = `DD 10`, `đầu 10N đuôi 20N` = `đầu 10 đuôi 20`.
- `30-79 đá 10` vẫn là một cặp đá. Chỉ từ khóa DEN/KEO mới mở dãy.
- Dãy thiếu số, thiếu thể loại/giá trị, ngược hoặc vượt phạm vi có cảnh báo; không lấy riêng số cuối để tính. Dãy chưa có thể loại không được ghép với danh sách số mới ở dòng kế tiếp.

## Kiểm tra

```powershell
node --test tests/central-dd.mjs tests/cheo.mjs tests/ranges.mjs
python -m unittest -v test_server.py
```

`index.html` và `dist/index.html` phải đồng bộ. Font tiếng Việt đã nhúng sẵn, không cần tải từ bên ngoài.
