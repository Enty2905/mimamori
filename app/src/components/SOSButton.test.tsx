import React from 'react';
import {Alert, Linking} from 'react-native';
import {render,fireEvent,waitFor, act} from '@testing-library/react-native';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {useAuthStore} from '../core/auth/useAuthStore';
import {SOSButton} from './SOSButton';
import {careApi} from '../core/api/careApi';
jest.mock('../core/api/careApi',()=>({careApi:{emergency:jest.fn(),profile:jest.fn(),saveProfile:jest.fn()}}));
beforeEach(()=>{jest.mocked(careApi.emergency).mockReset();jest.spyOn(Alert,'alert').mockImplementation(()=>{});});
afterEach(()=>jest.restoreAllMocks());
test('failed SOS stays visible, offers retry and never announces success',async()=>{
  jest.mocked(careApi.emergency).mockRejectedValue(new Error('offline'));
  const view=await render(<SOSButton />);
  await fireEvent.press(view.getByRole('button',{name:'Tôi cần trợ giúp'}));
  await fireEvent.press(view.getByRole('button',{name:'Gửi yêu cầu trợ giúp'}));
  expect(await view.findByText(/Chưa gửi được yêu cầu/)).toBeTruthy();
  expect(Alert.alert).not.toHaveBeenCalled();
  await fireEvent.press(view.getByRole('button',{name:'Thử gửi lại yêu cầu'}));
  expect(careApi.emergency).toHaveBeenCalledTimes(2);
  expect(jest.mocked(careApi.emergency).mock.calls[0][0]).toBe(jest.mocked(careApi.emergency).mock.calls[1][0]);
});
test('server receipt explicitly says device delivery is unconfirmed',async()=>{
  jest.mocked(careApi.emergency).mockResolvedValue({requestId:'synthetic',status:'RECORDED',recipientCount:1});
  const view=await render(<SOSButton />);
  await fireEvent.press(view.getByRole('button',{name:'Tôi cần trợ giúp'}));
  await fireEvent.press(view.getByRole('button',{name:'Gửi yêu cầu trợ giúp'}));
  expect(Alert.alert).toHaveBeenCalledWith(expect.any(String),expect.stringContaining('Chưa thể xác nhận họ đã nhận thông báo'));
});

test('saves a family number in the profile and opens the dialer after reopening offline', async () => {
  const user = {id: 917, username: 'elder', fullName: 'Test Elder', email: 'test@example.invalid', role: 'ELDERLY' as const};
  const phone = '+84900000000';
  const queryOptions = {defaultOptions:{queries:{retry:false,staleTime:Infinity,gcTime:Infinity},mutations:{gcTime:Infinity}}};
  const client = new QueryClient(queryOptions);
  client.setQueryData(['profile', user.id], user);
  await act(() => useAuthStore.setState({userId:user.id,role:'ELDERLY'}));
  jest.mocked(careApi.saveProfile).mockResolvedValue({...user,emergencyContact:phone});
  jest.mocked(careApi.profile).mockRejectedValue(new Error('offline'));
  const dial = jest.spyOn(Linking,'openURL').mockResolvedValue(undefined);
  try {
    const view = await render(<QueryClientProvider client={client}><SOSButton /></QueryClientProvider>);
    await fireEvent.press(view.getByRole('button',{name:'Tôi cần trợ giúp'}));
    await fireEvent.changeText(view.getByLabelText('Số điện thoại người thân'), '*123#');
    await fireEvent.press(view.getByRole('button',{name:'Lưu số người thân'}));
    expect(careApi.saveProfile).not.toHaveBeenCalled();
    await fireEvent.changeText(view.getByLabelText('Số điện thoại người thân'), '+84 900 000 000');
    await fireEvent.press(view.getByRole('button',{name:'Lưu số người thân'}));
    await view.findByRole('button',{name:'Gọi ngay cho người thân'});
    expect(careApi.saveProfile).toHaveBeenCalledWith({emergencyContact:phone}, user.id);
    await waitFor(() => expect(client.getQueryData(['emergencyPhone',user.id])).toBe(phone));
    await view.unmount();
    const fresh = new QueryClient(queryOptions);
    const offline = await render(<QueryClientProvider client={fresh}><SOSButton /></QueryClientProvider>);
    await fireEvent.press(offline.getByRole('button',{name:'Tôi cần trợ giúp'}));
    await fireEvent.press(await offline.findByRole('button',{name:'Gọi ngay cho người thân'}));
    expect(dial).toHaveBeenCalledWith('tel:' + phone);
    expect(careApi.emergency).not.toHaveBeenCalled();
    await offline.unmount();
    fresh.clear();
  } finally {
    client.clear();
    await act(() => useAuthStore.setState({userId:null,role:null}));
  }
});
