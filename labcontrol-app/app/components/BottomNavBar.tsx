import React from "react";
import { View, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Distância da barra até a borda de baixo, acima da área do sistema. */
const BOTTOM_GAP = 16;

interface BottomNavBarProps {
  activeTab?: "dashboard" | "devices" | "labs" | "chat" | "notifications" | "profile";
}

export function BottomNavBar({ activeTab = "dashboard" }: BottomNavBarProps) {
  const router = useRouter();
  // Com edge-to-edge (app.json), o app desenha atrás da barra de botões do
  // Android. O inset de baixo é a altura dessa barra (ou do gesto no iPhone).
  const insets = useSafeAreaInsets();

  const tabs = [
    { id: "dashboard", icon: "grid", route: "/Dashboard" },
    { id: "devices", icon: "map-outline", route: "/Devices" },
    { id: "labs", icon: "flash-outline", route: "/Labs" },
    { id: "chat", icon: "chatbubble-ellipses-outline", route: "/Chat" },
    { id: "notifications", icon: "notifications-outline", route: "/Notifications" },
    { id: "profile", icon: "person-outline", route: "/UserProfileSettings" },
  ];

  return (
    <View style={[styles.bottomTab, { bottom: BOTTOM_GAP + insets.bottom }]}>
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <TouchableOpacity
            key={tab.id}
            style={styles.tabItem}
            onPress={() => router.push(tab.route as any)}
          >
            <Ionicons
              name={tab.icon as any}
              size={18}
              color={isActive ? "#2563EB" : "#9CA3AF"}
            />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bottomTab: {
    position: "absolute",
    left: 22,
    right: 22,
    backgroundColor: "#fff",
    borderRadius: 24,
    paddingVertical: 11,
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 10,
  },
  tabItem: {
    alignItems: "center",
  },
});
