import { NavigatorScreenParams } from "@react-navigation/native";

export type AuthStackParamList = {
  Login: undefined;
  Register: undefined;
  Verify: undefined;
};

export type MainTabParamList = {
  Discover: undefined;
  Matches: undefined;
  GroupCalls: undefined;
  Notifications: undefined;
  Profile: undefined;
};

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  Chat: {
    matchId: string;
    peerName: string;
    peerUserId: string;
    conversationId?: string;
  };
  Call: {
    callId: string;
    callType?: "audio" | "video";
    peerName?: string;
  };
  GroupCallRoom: {
    roomId: string;
  };
};

