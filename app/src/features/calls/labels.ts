export const callsVi = {
  videoCall: "Gọi video",
  videoIncoming: "Cuộc gọi video đến",
  videoRinging: "Đang gọi…",
  videoConnecting: "Đang kết nối…",
  videoLive: "Đang trò chuyện",
  videoNotice:
    "Khi nhận cuộc gọi, mic và camera đã được cấp quyền sẽ tự bật. Bạn vẫn có thể nghe và xem khi cả hai đang tắt. Kết nối trực tiếp có thể để lộ địa chỉ IP cho bạn gọi. Rời ứng dụng sẽ kết thúc cuộc gọi.",
  videoMic: "Mic",
  videoCamera: "Camera",
  videoPlay: "Phát âm thanh",
  videoReceiveOnly:
    "Mic và camera đang tắt. Bạn vẫn có thể nghe và xem bên kia.",
  videoDenied:
    "{{device}} chưa được cấp quyền. Hãy cho phép trong cài đặt rồi bấm bật lại.",
  videoOccupied:
    "{{device}} có thể đang được dùng ở nơi khác. Hãy tắt ở đó rồi thử lại.",
  videoMissing: "Không tìm thấy thiết bị {{device}}. Hãy kết nối rồi thử lại.",
  videoUnavailable:
    "{{device}} chưa mở được. Hãy kiểm tra thiết bị và quyền truy cập rồi bật lại.",
  videoAccept: "Nhận cuộc gọi",
  videoReject: "Từ chối",
  videoEnd: "Kết thúc",
  videoMicOff: "Tắt mic",
  videoMicOn: "Bật mic",
  videoCamOff: "Tắt camera",
  videoCamOn: "Bật camera",
  videoBusy: "Người bạn gọi đang bận. Hãy thử lại sau.",
  videoError: "Không kết nối được. Hãy kiểm tra mạng và thử lại.",
  videoMedia:
    "Cần quyền dùng camera và mic. Hãy kiểm tra cài đặt và dùng bản app mới nhất.",
  videoEnded: "Cuộc gọi đã kết thúc.",
  videoTimeout: "Không có người trả lời.",
};
export const callsJa: Record<keyof typeof callsVi, string> = {
  videoCall: "ビデオ通話",
  videoIncoming: "ビデオ通話の着信",
  videoRinging: "呼び出し中…",
  videoConnecting: "接続中…",
  videoLive: "通話中",
  videoNotice:
    "応答後、許可済みのマイクとカメラが自動でオンになります。両方オフでも相手の声や映像を受信できます。直接接続するため相手にIPアドレスが伝わる場合があります。アプリを離れると通話が終了します。",
  videoMic: "マイク",
  videoCamera: "カメラ",
  videoPlay: "音声を再生",
  videoReceiveOnly: "マイクとカメラはオフです。相手の声や映像は受信できます。",
  videoDenied:
    "{{device}}の使用を設定で許可してから、もう一度オンにしてください。",
  videoOccupied:
    "{{device}}は使用中の可能性があります。他のアプリでの使用を終了し、再度お試しください。",
  videoMissing: "{{device}}が見つかりません。接続してから再度お試しください。",
  videoUnavailable:
    "{{device}}を使用できません。機器と許可を確認してから再度お試しください。",
  videoAccept: "応答する",
  videoReject: "拒否する",
  videoEnd: "終了する",
  videoMicOff: "マイクをオフ",
  videoMicOn: "マイクをオン",
  videoCamOff: "カメラをオフ",
  videoCamOn: "カメラをオン",
  videoBusy: "相手は通話中です。後でもう一度お試しください。",
  videoError: "接続できません。通信環境をご確認ください。",
  videoMedia: "カメラとマイクの許可を確認し、最新版のアプリをご利用ください。",
  videoEnded: "通話が終了しました。",
  videoTimeout: "応答がありません。",
};
