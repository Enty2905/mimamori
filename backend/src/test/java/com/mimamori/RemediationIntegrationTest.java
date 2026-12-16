package com.mimamori;

import com.mimamori.common.JwtService;
import com.mimamori.notification.entity.*;
import com.mimamori.notification.repository.CareAlertRepository;
import com.mimamori.userprofile.entity.*;
import com.mimamori.userprofile.repository.*;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Security and persistence regression tests against real MySQL and Flyway. Docker required. */
@SpringBootTest
@Testcontainers
class RemediationIntegrationTest {
    @Container
    static MySQLContainer<?> mysql = new MySQLContainer<>("mysql:8.4.10");

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry properties) {
        properties.add("spring.datasource.url", mysql::getJdbcUrl);
        properties.add("spring.datasource.username", mysql::getUsername);
        properties.add("spring.datasource.password", mysql::getPassword);
        properties.add("mimamori.jwt.secret", () -> "integration-only-private-key-32-bytes-or-more-do-not-deploy");
        properties.add("spring.ai.model.chat", () -> "none");
        properties.add("mimamori.queue.redis-enabled", () -> "false");
    }

    @Autowired WebApplicationContext context;
    @Autowired UserRepository users;
    @Autowired FamilyRelationshipRepository links;
    @Autowired CareAlertRepository alerts;
    @Autowired PasswordEncoder passwords;
    @Autowired JwtService jwt;
    @Autowired ObjectMapper json;
    @Autowired com.mimamori.medication.repository.MedicationLogRepository doses;
    @Autowired com.mimamori.medication.reminder.ReminderService reminders;
    @Autowired com.mimamori.agent.service.CareAgentService careAgent;
    @Autowired org.quartz.Scheduler scheduler;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired com.mimamori.notification.service.PushDispatcher dispatcher;
    @org.springframework.test.context.bean.override.mockito.MockitoBean
    com.mimamori.notification.service.PushGateway push;
    @org.springframework.test.context.bean.override.mockito.MockitoSpyBean
    com.mimamori.common.GroqService companion;
    MockMvc mvc;
    User elder;
    User caregiver;
    User outsider;
    String elderToken;
    String caregiverToken;
    String outsiderToken;
    final String password = "Synthetic-test-password-2026!";

    @BeforeEach
    void setup() {
        org.mockito.Mockito.lenient().when(push.send(org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.anyMap()))
                .thenReturn(com.mimamori.notification.service.PushGateway.Result.UNAVAILABLE);
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        elder = user(UserRole.ELDERLY);
        caregiver = user(UserRole.CAREGIVER);
        outsider = user(UserRole.CAREGIVER);
        links.save(new FamilyRelationship(caregiver, elder, "FAMILY", RelationshipStatus.ACCEPTED));
        elderToken = jwt.generateToken(elder.getId(), elder.getUsername(), "ELDERLY");
        caregiverToken = jwt.generateToken(caregiver.getId(), caregiver.getUsername(), "CAREGIVER");
        outsiderToken = jwt.generateToken(outsider.getId(), outsider.getUsername(), "CAREGIVER");
    }

    User user(UserRole role) {
        String username = "test_" + UUID.randomUUID().toString().substring(0, 16);
        return users.save(new User(username, username + "@example.invalid", passwords.encode(password), "Synthetic Test", role));
    }

    String body(Object value) { return json.writeValueAsString(value); }
    JsonNode data(String content) { return json.readTree(content).path("data"); }

    @Autowired com.mimamori.friends.FriendsService friends;

    @Test
    void videoCallsRequireConsentAndOngoingFriendship() throws Exception {
        var other = user(UserRole.ELDERLY);
        long a = elder.getId(), b = other.getId();
        var near = new com.mimamori.friends.FriendsController.Discovery(-3456,15320,
            com.mimamori.friends.FriendsController.Hobby.MUSIC);
        friends.show(a, near);
        friends.show(b, near);
        var source = UUID.fromString(friends.circle(a).handle());
        var target = UUID.fromString(friends.circle(b).handle());
        String path = "/api/video-calls/";
        String mine = "Bearer " + elderToken;
        String theirs = "Bearer " + jwt.generateToken(b,other.getUsername(),"ELDERLY");
        friends.act(a,target,com.mimamori.friends.FriendsController.Action.INVITE);
        mvc.perform(post(path+target).header("Authorization",mine)).andExpect(status().isForbidden());
        friends.act(b,source,com.mimamori.friends.FriendsController.Action.ACCEPT);
        String id = data(mvc.perform(post(path+target).header("Authorization",mine)).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString()).path("id").asText();
        mvc.perform(post(path+source).header("Authorization",theirs)).andExpect(status().isConflict());
        assertEquals(source.toString(),data(mvc.perform(get(path+"incoming").header("Authorization",theirs))
            .andReturn().getResponse().getContentAsString()).get(0).path("peer").asText());
        String url = path+id+"/";
        mvc.perform(post(url+"ACCEPT").header("Authorization",mine).contentType(MediaType.APPLICATION_JSON)
            .content("{}")).andExpect(status().isConflict());
        assertEquals("ACCEPTED",videoStep(url+"ACCEPT",theirs,"").path("stage").asText());
        videoStep(url+"OFFER",mine,"v=0 offer");
        assertEquals("ENDED",videoStep(url+"POLL","Bearer "+caregiverToken,"").path("stage").asText());
        assertEquals("v=0 offer",videoStep(url+"POLL",theirs,"").path("sdp").asText());
        videoStep(url+"ANSWER",theirs,"v=0 answer");
        assertEquals("v=0 answer",videoStep(url+"POLL",mine,"").path("sdp").asText());
        videoStep(url+"CONNECTED",mine,"");
        friends.act(b,source,com.mimamori.friends.FriendsController.Action.BLOCK);
        assertEquals("ENDED",videoStep(url+"POLL",mine,"").path("stage").asText());
    }

    @Test
    void familyVideoCallsWorkBetweenLinkedCaregiverAndElderOnly() throws Exception {
        var outsider = user(UserRole.CAREGIVER);
        String outsiderAuth = "Bearer " + jwt.generateToken(outsider.getId(), outsider.getUsername(), "CAREGIVER");
        String elderAuth = "Bearer " + elderToken;
        String careAuth = "Bearer " + caregiverToken;
        String base = "/api/video-calls/";

        mvc.perform(post(base + elder.getId()).header("Authorization", outsiderAuth))
                .andExpect(status().isForbidden());

        String id = data(mvc.perform(post(base + elder.getId()).header("Authorization", careAuth))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString()).path("id").asText();

        var incoming = data(mvc.perform(get(base + "incoming").header("Authorization", elderAuth))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        assertEquals(String.valueOf(caregiver.getId()), incoming.get(0).path("peer").asText());
        assertEquals(caregiver.getFullName(), incoming.get(0).path("peerName").asText());

        String url = base + id + "/";
        assertEquals("ACCEPTED", videoStep(url + "ACCEPT", elderAuth, "").path("stage").asText());
        videoStep(url + "OFFER", careAuth, "v=0 family-offer");
        assertEquals("v=0 family-offer", videoStep(url + "POLL", elderAuth, "").path("sdp").asText());
        videoStep(url + "ANSWER", elderAuth, "v=0 family-answer");
        assertEquals("v=0 family-answer", videoStep(url + "POLL", careAuth, "").path("sdp").asText());
        videoStep(url + "CONNECTED", careAuth, "");
        assertEquals("ENDED", videoStep(url + "END", elderAuth, "").path("stage").asText());
    }

    private JsonNode videoStep(String url,String token,String sdp) throws Exception {
        return data(mvc.perform(post(url).header("Authorization",token).contentType(MediaType.APPLICATION_JSON)
            .content(body(Map.of("sdp",sdp)))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }

    @Test
    void friendInboxPinsFamilyAndChecksMembershipForEveryMessage() throws Exception {
        var other = user(UserRole.ELDERLY);
        var stranger = user(UserRole.ELDERLY);
        long a = elder.getId(), b = other.getId();
        var near = new com.mimamori.friends.FriendsController.Discovery(-3456,15320,
            com.mimamori.friends.FriendsController.Hobby.MUSIC);
        friends.show(a, near);
        friends.show(b, near);
        var source = UUID.fromString(friends.circle(a).handle());
        var target = UUID.fromString(friends.circle(b).handle());
        String path = "/api/inbox/friends/";
        String mine = "Bearer " + elderToken;
        String theirs = "Bearer " + jwt.generateToken(b,other.getUsername(),"ELDERLY");
        String third = "Bearer " + jwt.generateToken(stranger.getId(),stranger.getUsername(),"ELDERLY");
        String payload = body(Map.of("clientId",UUID.randomUUID(),"text","Chào bạn"));
        friends.act(a,target,com.mimamori.friends.FriendsController.Action.INVITE);
        mvc.perform(post(path+target+"/text").header("Authorization",mine).contentType(MediaType.APPLICATION_JSON)
            .content(payload)).andExpect(status().isForbidden());
        friends.act(b,source,com.mimamori.friends.FriendsController.Action.ACCEPT);
        friends.hide(a);
        friends.hide(b);
        for (int i=0;i<2;i++)
            mvc.perform(post(path+target+"/text").header("Authorization",mine).contentType(MediaType.APPLICATION_JSON)
                .content(payload)).andExpect(status().isOk());
        var bytes = new byte[64];
        java.nio.ByteBuffer.wrap(bytes).putInt(4,0x66747970);
        String audio = java.util.Base64.getEncoder().encodeToString(bytes);
        mvc.perform(post(path+source+"/voice").header("Authorization",theirs).contentType(MediaType.APPLICATION_JSON)
            .content(body(Map.of("clientId",UUID.randomUUID(),"audio",audio)))).andExpect(status().isOk());
        var list = data(mvc.perform(get("/api/inbox").header("Authorization",mine)).andExpect(status().isOk())
            .andReturn().getResponse().getContentAsString());
        assertEquals("FAMILY",list.get(0).path("kind").asText());
        assertEquals(target.toString(),list.get(1).path("handle").asText());
        var thread = data(mvc.perform(get(path+target).header("Authorization",mine))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertEquals(2,thread.size());
        assertTrue(thread.get(0).path("mine").asBoolean());
        assertFalse(thread.get(1).path("mine").asBoolean());
        long clip = thread.get(1).path("id").asLong();
        String listen = path+target+"/voice/"+clip;
        mvc.perform(get(listen).header("Authorization",mine)).andExpect(status().isOk()).andExpect(jsonPath("$.data").value(audio));
        for (var unauthorized : java.util.List.of(third,"Bearer "+caregiverToken)) {
            mvc.perform(get(listen).header("Authorization",unauthorized)).andExpect(status().isForbidden());
            mvc.perform(get(path+target).header("Authorization",unauthorized)).andExpect(status().isForbidden());
        }
        friends.act(b,source,com.mimamori.friends.FriendsController.Action.BLOCK);
        mvc.perform(get(listen).header("Authorization",mine)).andExpect(status().isForbidden());
        mvc.perform(post(path+target+"/text").header("Authorization",mine).contentType(MediaType.APPLICATION_JSON)
            .content(payload)).andExpect(status().isForbidden());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM friend_messages WHERE id=?",Integer.class,clip));
    }

    @Test
    void discoveryIsMutualTemporaryAndSeparateFromFamily() throws Exception {
        var other = user(UserRole.ELDERLY);
        long a = elder.getId(), b = other.getId();
        var near = new com.mimamori.friends.FriendsController.Discovery(1605,10820,
            com.mimamori.friends.FriendsController.Hobby.WALK);
        String token = "Bearer " + elderToken;
        mvc.perform(get("/api/friends").header("Authorization","Bearer "+caregiverToken)).andExpect(status().isForbidden());
        mvc.perform(put("/api/friends/visibility").header("Authorization", token)
            .contentType(MediaType.APPLICATION_JSON).content(body(near))).andExpect(status().isOk());
        assertTrue(friends.circle(a).people().isEmpty());
        friends.show(b, new com.mimamori.friends.FriendsController.Discovery(1705,10820,near.hobby()));
        UUID target = UUID.fromString(friends.circle(b).handle());
        UUID source = UUID.fromString(friends.circle(a).handle());
        assertFalse(friends.circle(a).people().stream().anyMatch(p -> p.handle().equals(target.toString())));
        String invite = "/api/friends/" + target + "/INVITE";
        mvc.perform(post(invite).header("Authorization",token)).andExpect(status().is4xxClientError());
        friends.show(b, near);
        var view = data(mvc.perform(get("/api/friends").header("Authorization",token))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertEquals("CLOSE",view.path("people").get(0).path("status").asText());
        assertFalse(view.toString().contains("latCell") || view.toString().contains(other.getUsername()));
        friends.hide(b);
        mvc.perform(post(invite).header("Authorization",token)).andExpect(status().is4xxClientError());
        friends.show(b,near);
        mvc.perform(post(invite).header("Authorization",token)).andExpect(status().isOk());
        mvc.perform(post("/api/friends/"+target+"/ACCEPT").header("Authorization",token)).andExpect(status().is4xxClientError());
        assertEquals("RECEIVED",friends.circle(b).people().getFirst().status());
        friends.act(b,source,com.mimamori.friends.FriendsController.Action.ACCEPT);
        friends.hide(a);
        friends.act(a,target,com.mimamori.friends.FriendsController.Action.HELLO);
        assertTrue(friends.circle(b).people().getFirst().greeted());
        assertTrue(links.findByCaregiverIdAndElderlyId(a,b).isEmpty());
        friends.act(b,source,com.mimamori.friends.FriendsController.Action.BLOCK);
        friends.show(a,near);
        assertTrue(friends.circle(a).people().isEmpty());
        friends.act(b,source,com.mimamori.friends.FriendsController.Action.UNBLOCK);
        jdbc.update("UPDATE friend_profiles SET visible_until=UTC_TIMESTAMP()-INTERVAL 1 MINUTE WHERE owner=?",b);
        assertTrue(friends.circle(a).people().isEmpty());
        friends.expire();
        assertNull(jdbc.queryForObject("SELECT lat_cell FROM friend_profiles WHERE owner=?",Integer.class,b));
        friends.hide(a);
    }

    @Test
    void anonymousResetCannotChangePasswordOrEnumerateAccount() throws Exception {
        for (String identifier : new String[]{elder.getUsername(), "unknown_account"}) {
            mvc.perform(post("/api/auth/forgot-password").contentType(MediaType.APPLICATION_JSON)
                    .content(body(Map.of("usernameOrEmail", identifier, "newPassword", "Attacker-replacement!"))))
                    .andExpect(status().isServiceUnavailable());
        }
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("usernameOrEmail", elder.getUsername(), "password", password))))
                .andExpect(status().isOk());
        assertTrue(passwords.matches(password, users.findById(elder.getId()).orElseThrow().getPasswordHash()));
    }

    @Test
    void privateAuthRoutesRequireAuthentication() throws Exception {
        mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/auth/change-password").contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("currentPassword", password, "newPassword", "Another-password!"))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void outsidersCannotReadOrResolveAlertsAndRevokedLinksLoseAccess() throws Exception {
        CareAlert alert = new CareAlert();
        alert.setElderly(elder);
        alert.setCaregiver(caregiver);
        alert.setAlertType(AlertType.CHECKIN_CONCERN);
        alert.setSeverity(AlertSeverity.HIGH);
        alert.setDescription("Synthetic test only");
        alert = alerts.save(alert);
        String path = "/api/alerts/" + alert.getId();
        mvc.perform(put(path + "/read").header("Authorization", "Bearer " + outsiderToken)).andExpect(status().isForbidden());
        mvc.perform(put(path + "/resolve").header("Authorization", "Bearer " + outsiderToken)).andExpect(status().isForbidden());
        assertFalse(alerts.findById(alert.getId()).orElseThrow().getIsResolved());
        mvc.perform(put(path + "/read").header("Authorization", "Bearer " + caregiverToken)).andExpect(status().isOk());
        links.delete(links.findByCaregiverIdAndElderlyId(caregiver.getId(), elder.getId()).orElseThrow());
        mvc.perform(put(path + "/resolve").header("Authorization", "Bearer " + caregiverToken)).andExpect(status().isForbidden());
        mvc.perform(put(path + "/resolve").header("Authorization", "Bearer " + elderToken)).andExpect(status().isOk());
    }

    @Test
    void refreshRotatesAndLogoutInvalidatesAccessAndRefreshTokens() throws Exception {
        var login = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("usernameOrEmail", elder.getUsername(), "password", password))))
                .andExpect(status().isOk()).andReturn();
        String refresh = data(login.getResponse().getContentAsString()).path("refreshToken").asText();
        var rotation = mvc.perform(post("/api/auth/refresh").contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("refreshToken", refresh))))
                .andExpect(status().isOk()).andReturn();
        String next = data(rotation.getResponse().getContentAsString()).path("refreshToken").asText();
        assertNotEquals(refresh, next);
        mvc.perform(post("/api/auth/refresh").contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("refreshToken", refresh)))).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/auth/logout").header("Authorization", "Bearer " + elderToken)).andExpect(status().isOk());
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + elderToken)).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/auth/refresh").contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("refreshToken", next)))).andExpect(status().isUnauthorized());
    }

    @Test
    void legacyVietnameseCheckinFlagsConcernsWithoutAnAiProvider() throws Exception {
        var result = mvc.perform(post("/api/checkins").header("Authorization", "Bearer " + elderToken)
                .contentType(MediaType.APPLICATION_JSON).content(body(Map.of("mood", "Hơi mệt", "physicalHealth", "Chóng mặt", "sleepQuality", "Mất ngủ", "appetite", "Chán ăn"))))
                .andExpect(status().isOk()).andReturn();
        assertTrue(data(result.getResponse().getContentAsString()).path("concerningFlag").asBoolean());
        assertEquals("DIZZY", data(result.getResponse().getContentAsString()).path("physicalHealth").asText());
        mvc.perform(post("/api/checkins").header("Authorization", "Bearer " + elderToken)
                .contentType(MediaType.APPLICATION_JSON).content(body(Map.of("mood", "unknown", "physicalHealth", "GOOD", "sleepQuality", "GOOD", "appetite", "GOOD"))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void familyCareAccessAndEscalation() throws Exception {
        long e=elder.getId(), c=caregiver.getId();
        var key=UUID.randomUUID();
        var bytes=new byte[48];
        java.nio.ByteBuffer.wrap(bytes).putInt(4,0x66747970);
        var encoded=java.util.Base64.getEncoder().encodeToString(bytes);
        care.send(c,e,key,encoded);
        care.send(c,e,key,encoded);
        assertEquals(1,care.history(e,c).size());
        var clip=care.history(e,c).getFirst();
        assertEquals(encoded,care.listen(e,c,clip.id()));
        var textKey=UUID.randomUUID();
        care.sendText(e,c,textKey,"Con an com chua?");
        care.sendText(e,c,textKey,"Con an com chua?");
        care.sendText(c,e,UUID.randomUUID(),"Con vua an xong a.");
        var thread=care.messages(c,e);
        assertEquals(3,thread.size());
        assertEquals("VOICE",thread.get(0).kind());
        assertEquals("TEXT",thread.get(1).kind());
        assertEquals("Con an com chua?",thread.get(1).text());
        assertEquals("SPARSE",care.report(c,e).trend());
        assertEquals("SPARSE",care.report(c,e).medicationTrend());
        mvc.perform(get("/api/care/report/"+e).header("Authorization","Bearer "+caregiverToken)).andExpect(status().isOk());
        mvc.perform(get("/api/care/voice/"+c+"/"+clip.id()).header("Authorization","Bearer "+elderToken)).andExpect(status().isOk());
        assertEquals("CHANGE",care.trend(7,5,25,1));
        assertEquals("STEADY",care.trend(7,2,25,10));
        mvc.perform(post("/api/emergencies").header("Authorization","Bearer "+elderToken)
            .contentType(MediaType.APPLICATION_JSON).content(body(Map.of("requestId",key)))).andExpect(status().isOk());
        care.share(e,key,10,20);
        long id=alerts.findByElderlyIdOrderByCreatedAtDesc(e).getFirst().getId();
        assertEquals(1,care.position(c,id).size());
        jdbc.update("UPDATE care_alerts SET created_at=NOW()-INTERVAL 2 MINUTE WHERE id=?",id);
        care.remind();
        care.remind();
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM notifications WHERE event_key=?",Integer.class,c+":SOS_RETRY:"+id));
        links.delete(links.findByCaregiverIdAndElderlyId(c,e).orElseThrow());
        assertTrue(care.position(c,id).isEmpty());
        assertEquals(0,jdbc.queryForObject("SELECT COUNT(*) FROM family_voice WHERE id=?",Integer.class,clip.id()));
        org.junit.jupiter.api.Assertions.assertThrows(com.mimamori.common.ApiException.class,()->care.listen(e,c,clip.id()));
    }

    @Autowired com.mimamori.notification.service.FamilyCare care;

    @Test
    void emergencyRecordingIsIdempotentAndNeverClaimsDeviceDelivery() throws Exception {
        String request = body(Map.of("requestId", UUID.randomUUID()));
        long before = alerts.count();
        for (int repeat = 0; repeat < 2; repeat++) {
            var result = mvc.perform(post("/api/emergencies").header("Authorization", "Bearer " + elderToken)
                    .contentType(MediaType.APPLICATION_JSON).content(request)).andExpect(status().isOk()).andReturn();
            assertEquals("RECORDED", data(result.getResponse().getContentAsString()).path("status").asText());
            assertEquals(1, data(result.getResponse().getContentAsString()).path("recipientCount").asLong());
        }
        assertEquals(before + 1, alerts.count());
        mvc.perform(post("/api/emergencies").header("Authorization", "Bearer " + caregiverToken)
                .contentType(MediaType.APPLICATION_JSON).content(request)).andExpect(status().isForbidden());
        links.delete(links.findByCaregiverIdAndElderlyId(caregiver.getId(), elder.getId()).orElseThrow());
        mvc.perform(post("/api/emergencies").header("Authorization", "Bearer " + elderToken)
                .contentType(MediaType.APPLICATION_JSON).content(body(Map.of("requestId", UUID.randomUUID())))).andExpect(status().isConflict());
    }

    JsonNode medication(String token, java.time.LocalDate start) throws Exception {
        var result = mvc.perform(post("/api/medications").header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).content(body(Map.of("elderlyId", elder.getId(), "name", "Synthetic medication", "dosage", "synthetic unit", "startDate", start.toString(), "reminderTimes", java.util.List.of("23:59:00"), "timeZone", "Asia/Ho_Chi_Minh"))))
                .andExpect(status().isOk()).andReturn();
        return data(result.getResponse().getContentAsString());
    }

    @Test
    void missingCheckInStartsAtSixInTheEldersTimeZoneAndDoesNotRepeat() {
        // Select offsets where the same instant is 17:30 and 18:30 respectively.
        var utc = java.time.OffsetTime.now(java.time.ZoneOffset.UTC);
        int minutes = 17 * 60 + 30 - (utc.getHour() * 60 + utc.getMinute());
        minutes = Math.floorMod(minutes + 720, 1440) - 720;
        elder.setTimeZone(java.time.ZoneOffset.ofTotalSeconds(minutes * 60).getId());
        users.saveAndFlush(elder);
        careAgent.evaluateElderly(elder.getId());
        assertTrue(alerts.findByElderlyIdOrderByCreatedAtDesc(elder.getId()).isEmpty());

        elder.setTimeZone(java.time.ZoneOffset.ofTotalSeconds((minutes + 60) * 60).getId());
        users.saveAndFlush(elder);
        careAgent.evaluateElderly(elder.getId());
        careAgent.evaluateElderly(elder.getId());
        var active = alerts.findByElderlyIdOrderByCreatedAtDesc(elder.getId());
        assertEquals(1, active.size());
        assertEquals(AlertType.MISSED_CHECKIN, active.getFirst().getAlertType());
        assertEquals(caregiver.getId(), active.getFirst().getCaregiver().getId());
    }

    @Test
    void overdueDoseFromPreviousDayAlertsLinkedFamilyOnlyOnce() throws Exception {
        var zone = java.time.ZoneId.of(elder.getTimeZone());
        var today = java.time.LocalDate.now(zone);
        var med = medication(caregiverToken, today.plusDays(1));
        var dose = doses.findByMedicationId(med.path("id").asLong()).getFirst();
        var lateEvening = today.minusDays(2).atTime(23, 45);
        dose.setScheduledAt(lateEvening.atZone(zone).toInstant());
        dose.setScheduledTime(lateEvening);
        doses.saveAndFlush(dose);

        careAgent.evaluateElderly(elder.getId());
        careAgent.evaluateElderly(elder.getId());
        assertEquals(com.mimamori.medication.entity.MedicationStatus.MISSED,
                doses.findById(dose.getId()).orElseThrow().getStatus());
        var sent = alerts.findByElderlyIdOrderByCreatedAtDesc(elder.getId()).stream()
                .filter(alert -> alert.getAlertType() == AlertType.MISSED_MEDICATION).toList();
        assertEquals(1, sent.size());
        assertEquals(caregiver.getId(), sent.getFirst().getCaregiver().getId());
    }

    @Test
    void recurringDosesAndQuartzJobsPersistAndReconcileWithoutDuplication() throws Exception {
        var med = medication(caregiverToken, java.time.LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).plusDays(1));
        Long id = med.path("id").asLong();
        var initial = doses.findByMedicationId(id);
        assertTrue(initial.size() >= 6);
        var dose = initial.getFirst();
        assertTrue(scheduler.getMetaData().isJobStoreSupportsPersistence());
        var key = new org.quartz.JobKey(dose.getOccurrenceId(), "medication");
        assertTrue(scheduler.checkExists(key));
        assertTrue(jdbc.queryForObject("SELECT COUNT(*) FROM QRTZ_JOB_DETAILS WHERE JOB_NAME=?", Integer.class, dose.getOccurrenceId()) > 0);
        scheduler.deleteJob(key); // Simulate an interrupted reconciliation after data commit.
        reminders.materialize(id);
        reminders.materialize(id);
        assertEquals(initial.size(), doses.findByMedicationId(id).size());
        assertTrue(scheduler.checkExists(key));
        mvc.perform(delete("/api/medications/" + id).header("Authorization", "Bearer " + caregiverToken)).andExpect(status().isOk());
        assertFalse(scheduler.checkExists(key));
        assertTrue(doses.findByMedicationId(id).stream().allMatch(com.mimamori.medication.entity.MedicationLog::isCanceled));
    }

    @Test
    void confirmationIsIdempotentAndRejectsInvalidTransitions() throws Exception {
        var med = medication(caregiverToken, java.time.LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")));
        Long id = med.path("id").asLong();
        var dose = doses.findByMedicationId(id).getFirst();
        String path = "/api/medications/logs/" + dose.getId() + "/confirm";
        mvc.perform(post(path).header("Authorization", "Bearer " + outsiderToken).contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"TAKEN\"}")).andExpect(status().isForbidden());
        mvc.perform(post(path).header("Authorization", "Bearer " + elderToken).contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"PENDING\"}")).andExpect(status().isBadRequest());
        var first = mvc.perform(post(path).header("Authorization", "Bearer " + elderToken).contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"TAKEN\"}")).andExpect(status().isOk()).andReturn();
        var second = mvc.perform(post(path).header("Authorization", "Bearer " + elderToken).contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"TAKEN\"}")).andExpect(status().isOk()).andReturn();
        assertEquals(data(first.getResponse().getContentAsString()).path("confirmedAt"), data(second.getResponse().getContentAsString()).path("confirmedAt"));
        mvc.perform(post(path).header("Authorization", "Bearer " + elderToken).contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"SKIPPED\"}")).andExpect(status().isConflict());
        assertFalse(scheduler.checkExists(new org.quartz.JobKey(dose.getOccurrenceId(), "medication")));
    }

    @Test
    void reminderFireDeduplicatesAndNeverConfirmsTheDose() throws Exception {
        var med = medication(caregiverToken, java.time.LocalDate.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")));
        var dose = doses.findByMedicationId(med.path("id").asLong()).getFirst();
        jdbc.update("UPDATE medication_logs SET scheduled_at=? WHERE id=?",java.sql.Timestamp.from(java.time.Instant.now().minusSeconds(10)),dose.getId());
        reminders.fire(dose.getOccurrenceId()); reminders.fire(dose.getOccurrenceId());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM notifications WHERE event_key=?",Integer.class, elder.getId()+":dose:"+dose.getOccurrenceId()));
        var saved = doses.findById(dose.getId()).orElseThrow();
        assertEquals(com.mimamori.medication.entity.MedicationStatus.PENDING, saved.getStatus());
        assertNull(saved.getConfirmedAt());
    }

    @Test
    void pushOutboxRetriesOnlyUndeliveredDevicesWithRoutingOnlyPayloads() throws Exception {
        String device = UUID.randomUUID().toString();
        String syntheticToken = "synthetic-push-token-" + device;
        mvc.perform(put("/api/devices/"+device).header("Authorization","Bearer "+caregiverToken)
                .contentType(MediaType.APPLICATION_JSON).content(body(Map.of("platform","android","token",syntheticToken)))).andExpect(status().isOk());
        mvc.perform(post("/api/emergencies").header("Authorization","Bearer "+elderToken).contentType(MediaType.APPLICATION_JSON)
                .content(body(Map.of("requestId",UUID.randomUUID())))).andExpect(status().isOk());
        org.mockito.Mockito.when(push.send(org.mockito.ArgumentMatchers.eq(syntheticToken),org.mockito.ArgumentMatchers.anyString(),org.mockito.ArgumentMatchers.anyMap()))
                .thenReturn(com.mimamori.notification.service.PushGateway.Result.RETRY,com.mimamori.notification.service.PushGateway.Result.ACCEPTED);
        dispatcher.dispatch();
        assertEquals("RETRY",jdbc.queryForObject("SELECT status FROM notification_deliveries WHERE device_id=?",String.class,device));
        jdbc.update("UPDATE notification_deliveries SET next_attempt_at=NULL WHERE device_id=?",device);
        jdbc.update("UPDATE notifications SET next_attempt_at=NULL WHERE user_id=?",caregiver.getId());
        dispatcher.dispatch(); dispatcher.dispatch();
        assertEquals("ACCEPTED",jdbc.queryForObject("SELECT status FROM notification_deliveries WHERE device_id=?",String.class,device));
        assertEquals(2,jdbc.queryForObject("SELECT attempts FROM notification_deliveries WHERE device_id=?",Integer.class,device));
        var captor = org.mockito.ArgumentCaptor.forClass(Map.class);
        org.mockito.Mockito.verify(push,org.mockito.Mockito.times(2)).send(org.mockito.ArgumentMatchers.eq(syntheticToken),org.mockito.ArgumentMatchers.anyString(),captor.capture());
        assertEquals(caregiver.getId().toString(),captor.getValue().get("ownerId"));
        assertFalse(captor.getValue().containsKey("description"));
        assertFalse(captor.getValue().containsKey("medicationName"));
    }

    @Test
    void newFamilyLinksRequireElderlyConsentBeforeAnyCareDataAccess() throws Exception {
        var result=mvc.perform(post("/api/family/link").header("Authorization","Bearer "+outsiderToken)
                .contentType(MediaType.APPLICATION_JSON).content(body(Map.of("elderlyUsername",elder.getUsername()))))
                .andExpect(status().isOk()).andReturn();
        var link=data(result.getResponse().getContentAsString());
        assertEquals("PENDING",link.path("status").asText());
        assertEquals("",link.path("member").path("email").asText());
        mvc.perform(get("/api/medications?elderlyId="+elder.getId()).header("Authorization","Bearer "+outsiderToken)).andExpect(status().isForbidden());
        mvc.perform(get("/api/dashboard/overview?elderlyId="+elder.getId()).header("Authorization","Bearer "+outsiderToken)).andExpect(status().isForbidden());
        mvc.perform(get("/api/health-conditions").header("Authorization","Bearer "+outsiderToken)).andExpect(status().isBadRequest());
        mvc.perform(get("/api/health-conditions?elderlyId="+elder.getId()).header("Authorization","Bearer "+outsiderToken)).andExpect(status().isForbidden());
        mvc.perform(get("/api/routines/today?elderlyId="+elder.getId()).header("Authorization","Bearer "+outsiderToken)).andExpect(status().isForbidden());
        String accept="/api/family/link/"+link.path("relationshipId").asLong()+"/accept";
        mvc.perform(put(accept).header("Authorization","Bearer "+outsiderToken)).andExpect(status().isForbidden());
        mvc.perform(put(accept).header("Authorization","Bearer "+elderToken)).andExpect(status().isOk());
        mvc.perform(get("/api/medications?elderlyId="+elder.getId()).header("Authorization","Bearer "+outsiderToken)).andExpect(status().isOk());
        mvc.perform(get("/api/health-conditions?elderlyId="+elder.getId()).header("Authorization","Bearer "+outsiderToken)).andExpect(status().isOk());
        mvc.perform(get("/api/routines/today?elderlyId="+elder.getId()).header("Authorization","Bearer "+outsiderToken)).andExpect(status().isOk());
    }

    @Test
    void companionRetriesReuseMessagesAndNeverExposeUnlinkedHistory() throws Exception {
        var active=mvc.perform(get("/api/conversations/active").header("Authorization","Bearer "+elderToken)).andExpect(status().isOk()).andReturn();
        long conversation=data(active.getResponse().getContentAsString()).path("id").asLong();
        String request=body(Map.of("content","こんにちは", "requestId",UUID.randomUUID()));
        var first=mvc.perform(post("/api/conversations/"+conversation+"/messages").header("Authorization","Bearer "+elderToken).contentType(MediaType.APPLICATION_JSON).content(request)).andExpect(status().isOk()).andReturn();
        var repeat=mvc.perform(post("/api/conversations/"+conversation+"/messages").header("Authorization","Bearer "+elderToken).contentType(MediaType.APPLICATION_JSON).content(request)).andExpect(status().isOk()).andReturn();
        assertEquals(data(first.getResponse().getContentAsString()).path("id"),data(repeat.getResponse().getContentAsString()).path("id"));
        assertEquals(2,jdbc.queryForObject("SELECT COUNT(*) FROM chat_messages WHERE conversation_id=?",Integer.class,conversation));
        mvc.perform(get("/api/conversations/"+conversation+"/messages").header("Authorization","Bearer "+outsiderToken)).andExpect(status().isForbidden());
        mvc.perform(get("/api/conversations/"+conversation+"/messages").header("Authorization","Bearer "+caregiverToken)).andExpect(status().isForbidden());
    }

    @Test
    void streamedReplyCompletesAndReplayDoesNotGenerateAgain() throws Exception {
        org.mockito.Mockito.doReturn(reactor.core.publisher.Flux.just("Xin ","chào"))
                .when(companion).streamCompanionReply(org.mockito.ArgumentMatchers.anyString(),org.mockito.ArgumentMatchers.anyList());
        long id=data(mvc.perform(get("/api/conversations/active").header("Authorization","Bearer "+elderToken)).andReturn().getResponse().getContentAsString()).path("id").asLong();
        String request=body(Map.of("content","Xin chào", "requestId",UUID.randomUUID()));
        for(int attempt=0;attempt<2;attempt++){
            var pending=mvc.perform(post("/api/conversations/"+id+"/messages/stream").header("Authorization","Bearer "+elderToken).contentType(MediaType.APPLICATION_JSON).content(request))
                    .andExpect(request().asyncStarted()).andReturn();
            pending.getAsyncResult(5000);
            mvc.perform(asyncDispatch(pending)).andExpect(status().isOk()).andExpect(content().string(org.hamcrest.Matchers.containsString("event:done")))
                    .andExpect(result -> assertTrue(result.getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8).contains("Xin chào")));
        }
        org.mockito.Mockito.verify(companion,org.mockito.Mockito.times(1)).streamCompanionReply(org.mockito.ArgumentMatchers.anyString(),org.mockito.ArgumentMatchers.anyList());
        assertEquals(2,jdbc.queryForObject("SELECT COUNT(*) FROM chat_messages WHERE conversation_id=?",Integer.class,id));
    }

    @Test
    void failedStreamDoesNotPersistPartialReplyAndSameRequestCanRetry() throws Exception {
        org.mockito.Mockito.doReturn(reactor.core.publisher.Flux.concat(reactor.core.publisher.Flux.just("Partial"),reactor.core.publisher.Flux.error(new IllegalStateException("synthetic failure"))))
                .when(companion).streamCompanionReply(org.mockito.ArgumentMatchers.anyString(),org.mockito.ArgumentMatchers.anyList());
        long id=data(mvc.perform(get("/api/conversations/active").header("Authorization","Bearer "+elderToken)).andReturn().getResponse().getContentAsString()).path("id").asLong();
        String request=body(Map.of("content","Hello", "requestId",UUID.randomUUID()));
        var pending=mvc.perform(post("/api/conversations/"+id+"/messages/stream").header("Authorization","Bearer "+elderToken).contentType(MediaType.APPLICATION_JSON).content(request)).andReturn();
        pending.getAsyncResult(5000);
        mvc.perform(asyncDispatch(pending)).andExpect(content().string(org.hamcrest.Matchers.containsString("event:error")));
        assertEquals(1,jdbc.queryForObject("SELECT COUNT(*) FROM chat_messages WHERE conversation_id=?",Integer.class,id));
        org.mockito.Mockito.doReturn(reactor.core.publisher.Flux.just("Recovered"))
                .when(companion).streamCompanionReply(org.mockito.ArgumentMatchers.anyString(),org.mockito.ArgumentMatchers.anyList());
        var retry=mvc.perform(post("/api/conversations/"+id+"/messages/stream").header("Authorization","Bearer "+elderToken).contentType(MediaType.APPLICATION_JSON).content(request)).andReturn();
        retry.getAsyncResult(5000);mvc.perform(asyncDispatch(retry)).andExpect(content().string(org.hamcrest.Matchers.containsString("event:done")));
        assertEquals(2,jdbc.queryForObject("SELECT COUNT(*) FROM chat_messages WHERE conversation_id=?",Integer.class,id));
    }

    @Test
    void familyCallIsAssignedOnceAndOutcomeIsSharedAcrossRecipients() throws Exception {
        var sibling = user(UserRole.CAREGIVER);
        links.save(new FamilyRelationship(sibling, elder, "FAMILY", RelationshipStatus.ACCEPTED));
        String siblingToken = jwt.generateToken(sibling.getId(), sibling.getUsername(), "CAREGIVER");
        mvc.perform(post("/api/emergencies").header("Authorization", "Bearer " + elderToken)
                .contentType(MediaType.APPLICATION_JSON).content(body(Map.of("requestId", UUID.randomUUID()))))
                .andExpect(status().isOk());
        var copies = alerts.findByElderlyIdOrderByCreatedAtDesc(elder.getId()).stream()
                .filter(alert -> alert.getAlertType() == AlertType.EMERGENCY).toList();
        long first = copies.stream().filter(a -> a.getCaregiver().getId().equals(caregiver.getId())).findFirst().orElseThrow().getId();
        long second = copies.stream().filter(a -> a.getCaregiver().getId().equals(sibling.getId())).findFirst().orElseThrow().getId();
        assertEquals(403, call(first, outsiderToken, "CALLING"));
        assertEquals(403, call(first, elderToken, "CALLING"));

        var start = new java.util.concurrent.CountDownLatch(1);
        try (var threads = java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()) {
            var a = threads.submit(() -> { start.await(); return call(first, caregiverToken, "CALLING"); });
            var b = threads.submit(() -> { start.await(); return call(second, siblingToken, "CALLING"); });
            start.countDown();
            int aStatus = a.get(10, java.util.concurrent.TimeUnit.SECONDS);
            int bStatus = b.get(10, java.util.concurrent.TimeUnit.SECONDS);
            assertEquals(java.util.Set.of(200, 409), java.util.Set.of(aStatus, bStatus));
            String winner = aStatus == 200 ? caregiverToken : siblingToken;
            String next = aStatus == 200 ? siblingToken : caregiverToken;
            long claimed = aStatus == 200 ? first : second;
            long other = aStatus == 200 ? second : first;
            assertEquals(409, call(other, next, "REACHED"));
            assertEquals(200, call(claimed, winner, "UNREACHED"));
            assertEquals(200, call(other, next, "CALLING"));
            assertEquals(200, call(other, next, "REACHED"));
            assertEquals(200, call(other, next, "REACHED"));
        }
        for (var copy : copies) {
            var updated = alerts.findById(copy.getId()).orElseThrow();
            assertEquals(com.mimamori.notification.entity.CareAlert.CallStatus.REACHED, updated.getCallStatus());
            assertTrue(updated.getIsResolved());
            assertEquals(alerts.findById(first).orElseThrow().getCallOwner().getId(), updated.getCallOwner().getId());
        }
    }

    private int call(long id, String token, String status) throws Exception {
        return mvc.perform(put("/api/alerts/" + id + "/call").header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).content(body(Map.of("status", status))))
                .andReturn().getResponse().getStatus();
    }

    @Test
    void weeklyCheckinsShowOnlyActualReportsWithinSevenDates() throws Exception {
        var today = java.time.LocalDate.now(java.time.ZoneId.of(elder.getTimeZone()));
        for (int daysAgo : new int[]{7, 6, 2, 0}) {
            jdbc.update("INSERT INTO daily_checkins (elderly_id, checkin_date, mood, physical_health, sleep_quality, appetite) VALUES (?, ?, 'NORMAL', 'NORMAL', ?, 'NORMAL')",
                    elder.getId(), today.minusDays(daysAgo), daysAgo == 0 ? "GOOD" : "POOR");
        }
        String path = "/api/dashboard/overview?elderlyId=" + elder.getId();
        mvc.perform(get(path).header("Authorization", "Bearer " + outsiderToken)).andExpect(status().isForbidden());
        var result = mvc.perform(get(path).header("Authorization", "Bearer " + caregiverToken))
                .andExpect(status().isOk()).andReturn();
        var week = data(result.getResponse().getContentAsString()).path("weeklyCheckins");
        assertEquals(3, week.path("daysReported").asInt());
        assertEquals(1, week.path("topics").size());
        assertEquals("sleep", week.at("/topics/0/field").asText());
        assertEquals(today.minusDays(6).toString(), week.at("/topics/0/dates/0").asText());
        assertEquals(today.minusDays(2).toString(), week.at("/topics/0/dates/1").asText());
    }

    @Test
    void liveCareUpdatesReachLinkedFamilyAfterCheckinAndExcludeOutsiders() throws Exception {
        mvc.perform(get("/api/care/updates")).andExpect(status().isUnauthorized());
        var familyStream = mvc.perform(get("/api/care/updates").header("Authorization", "Bearer " + caregiverToken))
                .andExpect(request().asyncStarted()).andReturn();
        var outsiderStream = mvc.perform(get("/api/care/updates").header("Authorization", "Bearer " + outsiderToken))
                .andExpect(request().asyncStarted()).andReturn();
        try {
            awaitCareEvent(familyStream, "ready");
            awaitCareEvent(outsiderStream, "ready");
            mvc.perform(post("/api/checkins").header("Authorization", "Bearer " + elderToken)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body(Map.of("mood", "GOOD", "physicalHealth", "GOOD", "sleepQuality", "GOOD", "appetite", "GOOD"))))
                    .andExpect(status().isOk());
            awaitCareEvent(familyStream, "changed");
            assertFalse(outsiderStream.getResponse().getContentAsString().contains("event:changed"));
            assertFalse(familyStream.getResponse().getContentAsString().contains("GOOD"));
        } finally {
            familyStream.getRequest().getAsyncContext().complete();
            outsiderStream.getRequest().getAsyncContext().complete();
        }
    }

    private void awaitCareEvent(org.springframework.test.web.servlet.MvcResult stream, String event) throws Exception {
        long deadline = System.nanoTime() + java.time.Duration.ofSeconds(4).toNanos();
        String marker = "event:" + event;
        while (!stream.getResponse().getContentAsString().contains(marker) && System.nanoTime() < deadline) {
            Thread.sleep(20);
        }
        assertTrue(stream.getResponse().getContentAsString().contains(marker), "Expected " + marker);
    }

    @Test
    void publicApiContractContainsMobileBoundaries() throws Exception {
        var response=mvc.perform(get("/v3/api-docs")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var contract=json.readTree(response);
        for(String path:java.util.List.of("/api/auth/refresh","/api/emergencies","/api/reminders/upcoming","/api/conversations/{id}/messages/stream","/api/devices/{id}/mirrors","/api/alerts/{id}/call"))assertTrue(contract.path("paths").has(path),path);
        assertTrue(contract.path("components").path("schemas").path("MedicationLogDto").path("properties").has("occurrenceId"));
        String output=System.getenv("OPENAPI_EXPORT_PATH");
        if(output!=null){var destination=java.nio.file.Path.of(output);java.nio.file.Files.createDirectories(destination.getParent());java.nio.file.Files.writeString(destination,json.writerWithDefaultPrettyPrinter().writeValueAsString(contract)+"\n");}
    }

    @Test
    void emptyMedicationDashboardNeverReportsPerfectAdherence() throws Exception {
        var result=mvc.perform(get("/api/dashboard/overview?elderlyId="+elder.getId()).header("Authorization","Bearer "+caregiverToken))
                .andExpect(status().isOk()).andReturn();
        var dashboard=data(result.getResponse().getContentAsString());
        assertTrue(dashboard.path("todayMedications").isEmpty());
        assertTrue(dashboard.path("medicationAdherence").isNull());
        assertTrue(dashboard.path("recentSummary").path("medicationAdherenceRate").isNull());
    }

    @Test
    void profileValidatesPartialUpdatesWithoutAllowingRoleChanges() throws Exception {
        for (var update : java.util.List.of(Map.of("fullName", "   "), Map.of("languagePreference", "unsupported"), Map.of("phone", "x".repeat(31)))) {
            mvc.perform(put("/api/users/me").header("Authorization", "Bearer " + elderToken)
                    .contentType(MediaType.APPLICATION_JSON).content(body(update))).andExpect(status().isBadRequest());
        }
        mvc.perform(put("/api/users/me").header("Authorization", "Bearer " + elderToken)
                .contentType(MediaType.APPLICATION_JSON).content("{\"languagePreference\":\"ja\",\"phone\":\"\",\"role\":\"CAREGIVER\"}"))
                .andExpect(status().isOk());
        var saved = users.findById(elder.getId()).orElseThrow();
        assertEquals(UserRole.ELDERLY, saved.getRole());
        assertEquals("ja", saved.getLanguagePreference());
        assertEquals("", saved.getPhone());
    }
}
