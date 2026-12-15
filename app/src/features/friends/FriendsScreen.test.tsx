import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CircleScreen } from "./FriendsScreen";
import { requestData } from "../../core/api/client";
import * as Location from "expo-location";
import "../../core/localization/i18n";

jest.mock("expo-router", () => ({ router: { back: jest.fn() } }));
jest.mock("@expo/vector-icons", () => ({ MaterialCommunityIcons: () => null }));
jest.mock("expo-location", () => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));
jest.mock("../../core/api/client", () => ({
  ...jest.requireActual("../../core/api/client"),
  requestData: jest.fn(),
}));

const api = jest.mocked(requestData);
const empty = { handle: "", hobby: "WALK", secondsLeft: 0, people: [] };
async function open() {
  const client = new QueryClient({defaultOptions:{mutations:{gcTime:Infinity}}});
  return render(
    <QueryClientProvider client={client}>
      <CircleScreen owner={5} />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  jest.clearAllMocks();
  api.mockResolvedValue(empty);
});

test("does not access location on open and keeps discovery off when denied", async () => {
  const view = await open();
  const show = await view.findByRole("button", {
    name: "Bật tìm bạn trong 1 giờ",
  });
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  jest
    .mocked(Location.requestForegroundPermissionsAsync)
    .mockRejectedValueOnce(new Error("denied"));
  await fireEvent.press(show);
  await view.findByText(/Không lấy được vị trí/);
  expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  expect(api.mock.calls.every(([url]) => url === "/api/friends")).toBe(true);
  await view.unmount();
});

test("submits only coarse cells and chosen interest", async () => {
  jest
    .mocked(Location.requestForegroundPermissionsAsync)
    .mockResolvedValueOnce({
      granted: true,
      canAskAgain: true,
      status: "granted" as Location.PermissionStatus,
      expires: "never",
    });
  jest.mocked(Location.getCurrentPositionAsync).mockResolvedValueOnce({
    timestamp: 1,
    coords: {
      latitude: 16.054123,
      longitude: 108.205222,
      accuracy: 30,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
    },
  });
  const view = await open();
  await fireEvent.press(await view.findByRole("radio", { name: "Làm vườn" }));
  await fireEvent.press(
    view.getByRole("button", { name: "Bật tìm bạn trong 1 giờ" }),
  );
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      "/api/friends/visibility",
      expect.anything(),
      expect.objectContaining({
        method: "PUT",
        sessionOwner: 5,
        body: JSON.stringify({
          latCell: 1605,
          lonCell: 10821,
          hobby: "GARDEN",
        }),
      }),
    ),
  );
  await view.unmount();
});

test("can accept an incoming invitation while hidden without accessing GPS", async () => {
  const handle = "08b76da1-7624-4c47-ae21-6a003876202a";
  api.mockResolvedValueOnce({
    ...empty,
    people: [
      {
        handle,
        status: "RECEIVED",
        hobby: "WALK",
        greeted: false,
        sent: false,
      },
    ],
  });
  const view = await open();
  await fireEvent.press(await view.findByRole("button", { name: "Đồng ý" }));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      "/api/friends/" + handle + "/ACCEPT",
      expect.anything(),
      expect.objectContaining({ method: "POST", sessionOwner: 5 }),
    ),
  );
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  await view.unmount();
});
